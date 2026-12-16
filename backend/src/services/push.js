import webPush from 'web-push';

webPush.setVapidDetails(
  process.env.VAPID_SUBJECT,
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

// subscription: oggetto salvato in users.push_subscription dal browser (PWA)
export async function sendPush(subscription, { title, body, url }) {
  if (!subscription) return;
  try {
    await webPush.sendNotification(
      subscription,
      JSON.stringify({ title, body, url })
    );
  } catch (err) {
    console.error('Invio push fallito:', err.message);
  }
}
