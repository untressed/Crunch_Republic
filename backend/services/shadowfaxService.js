/**
 * Shadowfax On-Demand Hyperlocal / Flash Delivery Integration Service
 * Uses Shadowfax Client Gateway API (dale.shadowfax.in / dale.staging.shadowfax.in)
 */

const getBaseUrl = (environment = 'production') => {
  return environment === 'production'
    ? 'https://dale.shadowfax.in'
    : 'https://dale.staging.shadowfax.in';
};

/**
 * Normalizes status strings from Shadowfax webhooks and API
 */
const mapShadowfaxStatus = (sfxStatus = '') => {
  const s = String(sfxStatus).toLowerCase().trim();
  if (['allocating', 'order_created', 'created', 'new'].includes(s)) return 'allocating';
  if (['assigned', 'allotted', 'rider_assigned', 'accepted'].includes(s)) return 'assigned';
  if (['arrived_pickup', 'reached_store', 'reached_pickup', 'arrived_at_pickup'].includes(s)) return 'arrived_pickup';
  if (['picked_up', 'out_for_delivery', 'in_transit', 'dispatched'].includes(s)) return 'picked_up';
  if (['delivered', 'completed', 'successful'].includes(s)) return 'delivered';
  if (['cancelled', 'rejected', 'failed', 'returned', 'rts'].includes(s)) return 'cancelled';
  return 'allocating';
};

const buildSimulatedDispatch = (clientOrderId) => {
  const fakeSfxId = `SFX-MOCK-${Date.now().toString().slice(-6)}`;
  return {
    success: true,
    simulated: true,
    sfxOrderId: fakeSfxId,
    clientOrderId,
    status: 'allocating',
    trackingUrl: `https://flash.shadowfax.in/track/${fakeSfxId}`,
    riderName: 'Vikram Singh (Assigned Soon)',
    riderPhone: '+91 98765 00000',
    deliveryFee: 45,
    message: 'Simulated dispatch successful (No live Shadowfax API key configured).',
  };
};

const cleanPhone = (raw = '', fallback = '9876543210') => {
  const digits = String(raw).replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return fallback;
};

/**
 * 1. Check Serviceability between Crunch Republic pickup & customer delivery address
 */
const checkServiceability = async ({ pincode, restaurant }) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'production';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  if (!apiKey) {
    return {
      serviceable: true,
      simulated: true,
      estimatedDeliveryFee: 49,
      estimatedMinutes: 30,
      message: 'Shadowfax simulated response (Add API Key in Cafe Settings to connect live).',
    };
  }

  try {
    const targetPincode = pincode || restaurant?.shadowfaxStoreLocation?.pincode || '201309';
    const response = await fetch(
      `${baseUrl}/api/v1/clients/serviceability/?service=flash&pincodes=${encodeURIComponent(targetPincode)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Token ${apiKey.trim()}`,
        },
      }
    );

    const data = await response.json();
    return {
      serviceable: response.ok && data?.message !== 'Failure',
      estimatedDeliveryFee: 49,
      estimatedMinutes: 35,
      raw: data,
    };
  } catch (error) {
    console.error('Shadowfax checkServiceability error:', error.message);
    return {
      serviceable: true,
      estimatedDeliveryFee: 49,
      estimatedMinutes: 35,
      error: error.message,
    };
  }
};

/**
 * 2. Dispatch / Create an On-Demand Delivery Order with Shadowfax Live API
 */
const createDeliveryOrder = async (order, restaurant) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'production';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  const pickup = restaurant?.shadowfaxStoreLocation || {};
  const clientOrderId = `CR-${order._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`;

  if (!apiKey) {
    return buildSimulatedDispatch(clientOrderId);
  }

  const orderTotal = Number(order.grandTotal || order.subtotal || 100);
  const isPaid = order.paymentStatus === 'paid';
  const storeCode = process.env.SHADOWFAX_CLIENT_ID || 'CRUNCH_REP_001';

  const storeDetails = {
    name: restaurant.name || 'Crunch Republic',
    contact: cleanPhone(pickup.contactNumber || restaurant.contactNumber),
    address_line_1: pickup.address || restaurant.address || 'Shop No. 10, Vending zone 26 candor techspace facility, Gate No 3 Noida Sector 62A, Noida',
    city: pickup.city || 'Noida',
    state: pickup.state || 'Uttar Pradesh',
    pincode: String(pickup.pincode || '201309'),
    latitude: pickup.latitude || 28.621145,
    longitude: pickup.longitude || 77.364349,
    unique_code: storeCode,
  };

  const payload = {
    order_details: {
      client_order_id: clientOrderId,
      customer_order_id: clientOrderId,
      product_value: orderTotal,
      total_amount: orderTotal,
      payment_mode: isPaid ? 'Prepaid' : 'COD',
      cod_amount: isPaid ? 0 : orderTotal,
      order_service: 'regular',
    },
    pickup_details: storeDetails,
    return_details: {
      ...storeDetails,
      return_type: 'origin',
    },
    customer_details: {
      name: order.customerName || 'Customer',
      contact: cleanPhone(order.customerMobile),
      address_line_1: order.deliveryDetails?.address || order.deliveryAddress || 'Customer Delivery Address',
      address_line_2: order.deliveryDetails?.landmark || order.deskNumber || '',
      city: order.deliveryDetails?.city || pickup.city || 'Noida',
      state: pickup.state || 'Uttar Pradesh',
      pincode: String(order.deliveryDetails?.pincode || pickup.pincode || '201309'),
      ...(order.deliveryDetails?.latitude ? { latitude: order.deliveryDetails.latitude } : {}),
      ...(order.deliveryDetails?.longitude ? { longitude: order.deliveryDetails.longitude } : {}),
    },
    product_details: (order.items || []).map((item, idx) => ({
      sku_name: item.name || 'Food Item',
      sku_id: String(item.dish?._id || item.dish || `ITEM-${idx + 1}`),
      price: Number(item.price || 0),
      quantity: Number(item.quantity || 1),
      hsn_code: restaurant.sacCode || '996331',
    })),
  };

  try {
    const response = await fetch(`${baseUrl}/api/v3/clients/orders/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token ${apiKey.trim()}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await response.json();
    console.log('Shadowfax order create response:', JSON.stringify(data));

    const sfxOrderId =
      data?.data?.sfx_order_id ||
      data?.sfx_order_id ||
      data?.data?.order_id ||
      data?.order_id;

    const isSuccess =
      response.ok &&
      data?.message !== 'Failure' &&
      Boolean(sfxOrderId || data?.message === 'Success' || data?.success);

    if (isSuccess) {
      const resolvedId = sfxOrderId || clientOrderId;
      return {
        success: true,
        sfxOrderId: resolvedId,
        clientOrderId,
        status: mapShadowfaxStatus(data?.data?.status || data?.status || 'allocating'),
        trackingUrl: data?.data?.tracking_url || data?.tracking_url || `https://flash.shadowfax.in/track/${resolvedId}`,
        riderName: data?.data?.rider_name || data?.rider_name || 'Assigning Shadowfax Rider...',
        riderPhone: data?.data?.rider_contact || data?.rider_contact || '',
        deliveryFee: data?.data?.delivery_fee || data?.delivery_fee || 49,
        raw: data,
      };
    }

    const errDetails =
      typeof data?.errors === 'string'
        ? data.errors
        : data?.errors
          ? JSON.stringify(data.errors)
          : '';
    return {
      success: false,
      message: [data?.message, errDetails, data?.detail].filter(Boolean).join(': ') || 'Shadowfax rejected the dispatch request',
      raw: data,
    };
  } catch (error) {
    console.error('Shadowfax createDeliveryOrder network error:', error.message, error.cause?.code || '');
    return {
      success: false,
      message: `Shadowfax connection error (${error.cause?.code || error.message})`,
    };
  }
};

/**
 * 3. Fetch latest Shadowfax Order Tracking & Rider Info
 */
const getDeliveryStatus = async (sfxOrderId, restaurant) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'production';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  if (!apiKey || sfxOrderId.startsWith('SFX-MOCK-')) {
    return {
      success: true,
      simulated: true,
      sfxOrderId,
      status: 'assigned',
      riderName: 'Vikram Singh (Shadowfax Rider)',
      riderPhone: '+91 98765 43210',
      trackingUrl: `https://flash.shadowfax.in/track/${sfxOrderId}`,
      estimatedDeliveryTime: new Date(Date.now() + 25 * 60 * 1000),
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/v3/clients/orders/${encodeURIComponent(sfxOrderId)}/`, {
      method: 'GET',
      headers: {
        Authorization: `Token ${apiKey.trim()}`,
      },
    });

    const data = await response.json();
    if (response.ok && data?.message !== 'Failure') {
      const info = data?.data || data;
      return {
        success: true,
        sfxOrderId,
        status: mapShadowfaxStatus(info.status),
        riderName: info.rider_name || info.delivery_executive?.name || '',
        riderPhone: info.rider_contact || info.delivery_executive?.phone || '',
        riderLatitude: info.rider_latitude || info.delivery_executive?.latitude,
        riderLongitude: info.rider_longitude || info.delivery_executive?.longitude,
        trackingUrl: info.tracking_url || `https://flash.shadowfax.in/track/${sfxOrderId}`,
        raw: data,
      };
    }

    return {
      success: false,
      message: data?.message || 'Unable to fetch Shadowfax tracking details',
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

/**
 * 4. Cancel Shadowfax Delivery
 */
const cancelDeliveryOrder = async (sfxOrderId, reason = 'Cancelled by restaurant', restaurant) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'production';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  if (!apiKey || sfxOrderId.startsWith('SFX-MOCK-')) {
    return {
      success: true,
      simulated: true,
      sfxOrderId,
      status: 'cancelled',
      message: 'Shadowfax order cancelled successfully (Simulated).',
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/v3/clients/orders/${encodeURIComponent(sfxOrderId)}/cancel/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Token ${apiKey.trim()}`,
      },
      body: JSON.stringify({ reason }),
    });

    const data = await response.json();
    return {
      success: response.ok && data?.message !== 'Failure',
      status: 'cancelled',
      message: data?.message || 'Shadowfax delivery cancelled successfully',
    };
  } catch (error) {
    return { success: false, message: error.message };
  }
};

module.exports = {
  mapShadowfaxStatus,
  checkServiceability,
  createDeliveryOrder,
  getDeliveryStatus,
  cancelDeliveryOrder,
};
