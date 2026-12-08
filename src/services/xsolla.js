// Xsolla payments — every real-money purchase in Frontier (adding funds, buying a membership card) goes
// through Xsolla Pay Station. The SDK is NOT configured yet, so checkout runs in SANDBOX SIMULATION: the
// OS shows a Pay Station–style sheet, nothing is charged and the order is approved locally.
//
// To go live:
//   1. Create a project in Xsolla Publisher Account → note the Project ID and Merchant ID.
//   2. Add SKUs for the funds packs and the cards (ids below in PRODUCTS / TIERS[].sku).
//   3. Run a small backend with your API key (NEVER ship the key in the OS). It exposes:
//        POST {tokenUrl}           {sku, amount, currency, user} → {token, orderId}
//        GET  {statusUrl}?order=ID                               → {status:'done'|'pending'|'canceled'}
//      The backend creates the payment token (POST /merchant/v2/merchants/{merchant}/token) and records
//      the order from Xsolla's webhook (payment / order_paid), so status is server-authoritative.
//   4. configure({ projectId, merchantId, tokenUrl, statusUrl, sandbox:false }) — persisted.
// C++ port: XsollaStore (Pay Station URL in the system browser, then poll the backend for the order).
import { OS } from '../os/system.js';

const DEFAULT = { projectId: '', merchantId: '', tokenUrl: '', statusUrl: '', sandbox: true };

export class XsollaService {
  constructor() { this.cfg = { ...DEFAULT, ...(OS.storage.get('xsolla', null) || {}) }; }
  get configured() { return !!(this.cfg.projectId && this.cfg.tokenUrl && this.cfg.statusUrl); }
  get mode() { return this.configured ? (this.cfg.sandbox ? 'sandbox' : 'live') : 'simulated'; }
  configure(c) { this.cfg = { ...this.cfg, ...c }; OS.storage.set('xsolla', this.cfg); OS.bus.emit('xsolla:config', this.cfg); }
  payStationUrl(token) { return `https://${this.cfg.sandbox ? 'sandbox-' : ''}secure.xsolla.com/paystation4/?token=${encodeURIComponent(token)}`; }

  /**
   * Run a checkout. order = { sku, amount (USD cents), title, sub }.
   * `ui(order)` renders the simulated Pay Station when the SDK is not configured; it resolves with
   * { method } when the user pays, or null when they cancel.
   * Resolves { ok:true, orderId, method, simulated } or { ok:false, reason }.
   */
  async checkout(order, ui) {
    if (!this.configured) {
      const r = await ui(order, { simulated: true });
      if (!r) return { ok: false, reason: 'canceled' };
      return { ok: true, orderId: 'SIM-' + Date.now().toString(36).toUpperCase(), method: r.method, simulated: true };
    }
    // live / sandbox: backend makes the token, Pay Station opens in a window, backend confirms the order
    try {
      const user = OS.services.account?.session;
      const res = await fetch(this.cfg.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: order.sku, amount: order.amount / 100, currency: 'USD', user: { id: user?.epicId || user?.puid || 'guest', name: user?.displayName || OS.settings.get('driverName') } }) });
      if (!res.ok) return { ok: false, reason: `Token request failed (${res.status})` };
      const { token, orderId } = await res.json();
      const win = window.open(this.payStationUrl(token), 'xsolla', 'width=740,height=760');
      for (let i = 0; i < 300; i++) {                       // up to ~10 minutes
        await new Promise((r) => setTimeout(r, 2000));
        const st = await fetch(`${this.cfg.statusUrl}?order=${encodeURIComponent(orderId)}`).then((r) => r.json()).catch(() => null);
        if (st?.status === 'done') { try { win?.close(); } catch {} return { ok: true, orderId, method: 'xsolla', simulated: false }; }
        if (st?.status === 'canceled' || (win && win.closed && st?.status !== 'pending')) return { ok: false, reason: 'canceled' };
      }
      return { ok: false, reason: 'timeout' };
    } catch (e) { return { ok: false, reason: e.message }; }
  }
}
