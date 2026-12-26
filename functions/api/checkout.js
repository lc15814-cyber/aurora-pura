const SUPABASE_URL = 'https://sflzhdfzagtbyhtpcmdh.supabase.co';
const SUPABASE_KEY = 'sb_publishable_464YOy_jJiidi95MFigw6w_8vi2nTl6';
function json(body, status) { return new Response(JSON.stringify(body), { status: status || 200, headers: { 'Content-Type': 'application/json' } }); }
export async function onRequestPost(context) {
  const env = context.env || {};
  if (!env.MP_ACCESS_TOKEN) return json({ error: 'missing_secret', message: 'MP_ACCESS_TOKEN nao configurado no Cloudflare.' }, 501);
  let data;
  try { data = await context.request.json(); } catch (e) { return json({ error: 'invalid_json' }, 400); }
  const items = Array.isArray(data && data.items) ? data.items : [];
  if (!items.length || items.length > 20) return json({ error: 'invalid_items' }, 400);
  const wanted = new Map();
  for (const it of items) {
    const slug = String((it && it.slug) || '');
    const qty = Number(it && it.quantity);
    if (!/^[a-z0-9-]+$/.test(slug) || !Number.isInteger(qty) || qty < 1 || qty > 50) return json({ error: 'invalid_item' }, 400);
    wanted.set(slug, (wanted.get(slug) || 0) + qty);
  }
  const slugs = [...wanted.keys()];
  const q = SUPABASE_URL + '/rest/v1/products?select=slug,name,price,active&active=eq.true&slug=in.(' + slugs.join(',') + ')';
  const pres = await fetch(q, { headers: { apikey: SUPABASE_KEY, Authorization: 'Bearer ' + SUPABASE_KEY } });
  if (!pres.ok) return json({ error: 'products_unavailable' }, 502);
  const products = await pres.json();
  if (!Array.isArray(products) || products.length !== slugs.length) return json({ error: 'product_not_found' }, 400);
  const mpItems = products.map(function (p) { return { id: p.slug, title: p.name, quantity: wanted.get(p.slug), currency_id: 'BRL', unit_price: Number(p.price) }; });
  const origin = new URL(context.request.url).origin;
  const pref = {
    items: mpItems,
    external_reference: crypto.randomUUID(),
    back_urls: { success: origin + '/', pending: origin + '/', failure: origin + '/' },
    auto_return: 'approved',
    statement_descriptor: 'AURORA PURA'
  };
  const mres = await fetch('https://api.mercadopago.com/checkout/preferences', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + env.MP_ACCESS_TOKEN, 'Content-Type': 'application/json' },
    body: JSON.stringify(pref)
  });
  const mdata = await mres.json().catch(function () { return {}; });
  if (!mres.ok || !mdata.init_point) return json({ error: 'mercadopago_error', status: mres.status }, 502);
  return json({ init_point: mdata.init_point, preference_id: mdata.id });
}
export async function onRequestGet() { return json({ ok: true, endpoint: 'checkout', method: 'POST' }); }
