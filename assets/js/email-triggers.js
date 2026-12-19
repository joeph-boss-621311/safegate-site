/* ═══════════════════════════════════════════
   SAFEGATE — email-triggers.js
   Shared helper to call the send-email Edge Function
   Include this in pages that need to trigger emails:
   - dashboard-seller.js  (seller_shipped, dispute_seller_response)
   - dashboard-buyer.js   (buyer_confirmed, dispute_raised)
   - admin.js / admin-transactions.js (dispute_resolved, frozen, banned)

   The paystack-webhook edge function handles:
   - transaction_created (call after inserting transaction)
   - payment_confirmed   (auto-fires on webhook charge.success)
═══════════════════════════════════════════ */

const SUPABASE_URL = 'https://wrhwppgboydcsljnkwtm.supabase.co'

/**
 * Send an email notification via the send-email Edge Function
 * @param {string} type - Email type (see send-email/index.ts)
 * @param {object} data - Data for the email template
 * @param {string} accessToken - Supabase session access token
 */
async function sendEmailNotification(type, data, accessToken) {
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/send-email`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ type, data }),
    })

    const result = await res.json()

    if (!res.ok || result.error) {
      console.warn('[SafeGate Email] Failed:', result.error || res.status)
      return false
    }

    console.log(`[SafeGate Email] Sent: type=${type} sent=${result.sent}`)
    return true
  } catch (err) {
    // Email failure should NEVER block the main action
    // Log and continue — the transaction still completes
    console.warn('[SafeGate Email] Error (non-blocking):', err.message)
    return false
  }
}
