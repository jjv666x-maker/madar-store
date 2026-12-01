import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { buildOrderSnapshot, canonicalizeItems, validateDeliveryDetails } from './order-core.mjs';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
});

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'الطريقة غير مدعومة.' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authorization = req.headers.get('Authorization');
  if (!url || !anonKey || !serviceKey) return json({ error: 'خدمة الطلبات غير مهيأة.' }, 503);
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'سجّل الدخول بحسابك قبل إرسال الطلب.' }, 401);

  const authClient = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } });
  const { data: { user }, error: authError } = await authClient.auth.getUser();
  if (authError || !user || (user as { is_anonymous?: boolean }).is_anonymous) return json({ error: 'يلزم حساب زبون مسجّل لإرسال الطلب.' }, 401);

  let payload: Record<string, unknown>;
  const contentLength = Number(req.headers.get('content-length') || 0);
  if (contentLength > 16000) return json({ error: 'حجم الطلب كبير جدًا.' }, 413);
  try { payload = await req.json(); } catch { return json({ error: 'بيانات الطلب غير صالحة.' }, 400); }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return json({ error: 'بيانات الطلب غير صالحة.' }, 400);
  const requestId = payload.request_id;
  if (typeof requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return json({ error: 'معرّف الطلب غير صالح.' }, 400);
  }

  let items;
  try { items = canonicalizeItems(payload.items); }
  catch (error) { return json({ error: error instanceof Error ? error.message : 'عناصر الطلب غير صالحة.' }, 400); }

  let customer;
  try { customer = validateDeliveryDetails(payload.customer); }
  catch (error) { return json({ error: error instanceof Error ? error.message : 'بيانات التوصيل غير صالحة.' }, 400); }

  const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const selectFields = 'id,order_number,total_price,status,created_at,items,customer_id,request_id';
  const { data: previous, error: previousError } = await db.from('orders')
    .select(`${selectFields},customer_name,customer_phone,customer_address`)
    .eq('request_id', requestId).maybeSingle();
  if (previousError) return json({ error: 'تعذر التحقق من المحاولة السابقة.' }, 503);
  if (previous) {
    if (previous.customer_id !== user.id) return json({ error: 'معرّف الطلب مستخدم لمحاولة أخرى.' }, 409);
    if (!sameItems(previous.items, items) || previous.customer_name !== customer.name || previous.customer_phone !== customer.phone || previous.customer_address !== customer.address) {
      return json({ error: 'معرّف المحاولة مرتبط ببيانات مختلفة؛ ابدأ محاولة جديدة بعد حسم السابقة.' }, 409);
    }
    return json(publicOrder(previous));
  }

  const ids = items.map((item) => item.product_id);
  const { data: products, error: productsError } = await db.from('products')
    .select('id,name,price_iqd,is_published,merchant_product_id')
    .in('id', ids)
    .eq('is_published', true);
  if (productsError) return json({ error: 'تعذر التحقق من المنتجات والأسعار.' }, 503);
  const productsById = new Map((products || []).map((product) => [String(product.id).toLowerCase(), product]));
  const merchantProductIds = [...new Set((products || [])
    .map((product) => product.merchant_product_id)
    .filter((value): value is string => typeof value === 'string' && value.length > 0))];
  let stockByMerchantProductId = new Map();
  if (merchantProductIds.length) {
    const { data: merchantProducts, error: stockError } = await db.from('madar_merchant_products')
      .select('id,stock')
      .in('id', merchantProductIds);
    if (stockError) return json({ error: 'تعذر التحقق من المخزون.' }, 503);
    stockByMerchantProductId = new Map((merchantProducts || []).map((product) => [String(product.id).toLowerCase(), Number(product.stock)]));
  }

  let snapshot;
  try { snapshot = buildOrderSnapshot(items, productsById, stockByMerchantProductId); }
  catch (error) { return json({ error: error instanceof Error ? error.message : 'أحد المنتجات لم يعد متاحًا.' }, 409); }

  const orderNumber = `MD-${crypto.randomUUID().replaceAll('-', '').slice(0, 20).toUpperCase()}`;
  const row = {
    request_id: requestId,
    customer_id: user.id,
    order_number: orderNumber,
    total_price: snapshot.total_price,
    customer_name: customer.name,
    customer_address: customer.address,
    customer_phone: customer.phone,
    status: 'بانتظار التأكيد',
    items: snapshot.items,
  };
  const { data: created, error: insertError } = await db.from('orders').insert(row).select(selectFields).single();
  if (!insertError && created) return json(publicOrder(created), 201);

  // A concurrent retry may win the unique request_id index. Return that same order only to its owner.
  if (insertError?.code === '23505') {
    const { data: raced, error: raceError } = await db.from('orders')
      .select(`${selectFields},customer_name,customer_phone,customer_address`)
      .eq('request_id', requestId).maybeSingle();
    if (!raceError && raced?.customer_id === user.id && sameItems(raced.items, items) && raced.customer_name === customer.name && raced.customer_phone === customer.phone && raced.customer_address === customer.address) return json(publicOrder(raced));
    if (!raceError && raced) return json({ error: 'معرّف الطلب مستخدم لمحاولة أخرى.' }, 409);
  }
  console.error('Order insert failed:', insertError?.code || 'unknown');
  return json({ error: 'لم يتأكد حفظ الطلب؛ أعد المحاولة بالسلة نفسها لتجنب التكرار.' }, 503);
});

function publicOrder(order: Record<string, unknown>) {
  return {
    id: String(order.id),
    order_number: order.order_number,
    total_price: order.total_price,
    status: order.status,
    created_at: order.created_at,
    items: order.items,
  };
}

function sameItems(saved: unknown, requested: Array<{ product_id: string; qty: number }>) {
  if (!Array.isArray(saved)) return false;
  const normalized = saved.map((item) => ({ product_id: String((item as Record<string, unknown>).product_id || '').toLowerCase(), qty: Number((item as Record<string, unknown>).qty) }))
    .sort((a, b) => a.product_id.localeCompare(b.product_id));
  return JSON.stringify(normalized) === JSON.stringify(requested);
}
