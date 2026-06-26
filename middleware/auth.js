const { supabase } = require('../services/supabase');

module.exports = async (req, res, next) => {
  if (!process.env.SUPABASE_URL) {
    // If Supabase is offline/unconfigured, mock a default user for testing
    req.user = { id: 'test@stayvista.com', email: 'test@stayvista.com', name: 'Test StayVista User' };
    return next();
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Unauthorized. Authorization header is missing or invalid.' });
  }

  const email = authHeader.split(' ')[1].trim();

  // Verify StayVista email domain check
  if (!email.includes('stayvista')) {
    return res.status(403).json({ error: 'Unauthorized. Only StayVista accounts are allowed.' });
  }

  try {
    // Fetch user record by email
    let { data: user, error } = await supabase
      .from('users')
      .select('*')
      .eq('email', email)
      .maybeSingle();

    if (error) {
      console.error('[Auth Middleware] Database select error:', error);
      return res.status(500).json({ error: 'Database verification failed.' });
    }

    if (!user) {
      // Auto-generate name from email (e.g. "jesin.saji@stayvista.com" -> "Jesin Saji")
      const namePart = email.split('@')[0];
      const name = namePart
        .split(/[\._-]/)
        .map(word => word.charAt(0).toUpperCase() + word.slice(1))
        .join(' ');

      // Create new user record
      const { data: newUser, error: insertError } = await supabase
        .from('users')
        .insert({
          id: email, // use email directly as ID
          email,
          name,
          role: 'editor'
        })
        .select()
        .single();

      if (insertError) {
        console.error('[Auth Middleware] Database insert error:', insertError);
        return res.status(500).json({ error: 'Failed to register user in database.' });
      }
      user = newUser;
    } else {
      // Update lastLoginAt
      await supabase
        .from('users')
        .update({ lastLoginAt: new Date().toISOString() })
        .eq('id', user.id);
    }

    req.user = user;
    next();
  } catch (err) {
    console.error('[Auth Middleware] Critical verification error:', err);
    return res.status(500).json({ error: 'Internal server error validating token.' });
  }
};
