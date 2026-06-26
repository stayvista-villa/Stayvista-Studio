require('dotenv').config();
const { sendJobEmail } = require('./services/mailer');
const { supabase } = require('./services/supabase');

async function testMail() {
  console.log('--- Nodemailer SMTP Connection Test ---');
  console.log(`SMTP User: ${process.env.SMTP_USER}`);
  console.log(`SMTP From: ${process.env.SMTP_FROM}`);

  // 1. Ensure a test user exists in the public users table so the query succeeds
  const testEmail = "mahesh.rahate@stayvista.com";
  console.log(`Creating/Ensuring test user in Supabase public.users table for: ${testEmail}...`);
  
  const { data: user, error: userError } = await supabase
    .from('users')
    .upsert({
      id: testEmail,
      email: testEmail,
      name: 'Mahesh Rahate',
      role: 'editor'
    })
    .select()
    .single();

  if (userError) {
    console.error('Error creating test user in database:', userError);
    process.exit(1);
  }

  console.log('User verified in database:', user);

  // 2. Dispatch the mock email
  const mockResult = {
    reelUrl: '/outputs/test_reel.mp4',
    caption: `POV: monsoon mornings at Sol de Goa where the rain sounds like a lullaby 🌧️\n\nBackwaters whisper just beyond the palms 🌴\nSol de Goa wraps you in tropical stillness ✨\nPoolside bar open even when the skies aren't 🍹\nLate breakfast on the deck as clouds roll in low 🌿\n\nTag who you're bringing here 👇`,
    hashtags: '#StayVista #StayVistaVillas #SoldeGoa #GoaVillas #MonsoonGetaway #LuxuryVilla'
  };

  try {
    await sendJobEmail(user.id, 'Test Sol de Goa', mockResult);
    console.log('\nSUCCESS! Check the inbox of:', testEmail);
  } catch (err) {
    console.error('\nERROR: Nodemailer failed to send email:', err);
  }
}

testMail();
