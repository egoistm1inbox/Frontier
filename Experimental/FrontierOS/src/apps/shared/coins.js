// Shared "not enough coins" flow: explains the shortfall and offers to top up in Exchange.
import { OS } from '../../os/system.js';
import { h } from '../../os/ui.js';
import { COIN, fmtCoin, coinSvg } from '../../services/wallet.js';

/** Ask to top up `coin` by `short` units. Resolves true when the user went to Exchange. */
export async function needCoins(coin, short, what = 'this') {
  const c = COIN[coin], W = OS.services.wallet;
  const body = h('div', { class: 'cn-need', style: { display: 'flex', alignItems: 'center', gap: '16px' } },
    h('span', { html: coinSvg(coin, 52), style: { display: 'flex' } }),
    h('div', { style: { display: 'flex', flexDirection: 'column', gap: '4px', fontSize: '18px' } },
      h('span', null, `You need `, h('b', null, fmtCoin(short, coin)), ` more for ${what}.`),
      h('small', { style: { color: 'var(--text3)', fontSize: '16px' } }, `Balance ${fmtCoin(W.balance(coin), coin)}${c.appLabel ? ` · ${c.name} is spent in ${c.appLabel}` : ''}`)));
  const v = await OS.ui.dialog({ title: `Not enough ${c.name}`, body, actions: [{ label: 'Cancel', value: 'c', variant: 'text' }, { label: `Get ${c.name}`, value: 'go', variant: 'filled' }] });
  if (v !== 'go') return false;
  OS.launch('exchange', { tab: W.balance('CR') >= short * W.rate(coin, 'CR') * 1.02 ? 'buy' : 'swap', coin, amount: short });
  return true;
}
