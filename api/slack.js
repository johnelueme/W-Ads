// Posts a message to the Slack channel behind SLACK_WEBHOOK_URL.
// channel:'brands' uses SLACK_BRANDS_WEBHOOK_URL when it is set (batch halfway alerts).
const { access, body } = require('./_auth');

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
    const b = body(req);
    const hook = (b.channel === 'brands' && process.env.SLACK_BRANDS_WEBHOOK_URL) || process.env.SLACK_WEBHOOK_URL;
    if (!hook) return res.status(500).json({ code: 'server_not_connected', error: 'SLACK_WEBHOOK_URL is missing in Vercel settings.' });
    const who = await access(req);
    if (!who) return res.status(401).json({ code: 'unauthorized', error: 'Sign in with an email that is on the team.' });
    const text = String(b.text || '').slice(0, 3500);
    if (!text) return res.status(400).json({ error: 'Empty message' });
    const r = await fetch(hook, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text })
    });
    if (!r.ok) return res.status(502).json({ code: 'tool_error', error: 'Slack said: ' + (await r.text()).slice(0, 200) });
    return res.json({ ok: true });
  } catch (e) {
    return res.status(502).json({ code: 'tool_error', error: String(e.message || e) });
  }
};
