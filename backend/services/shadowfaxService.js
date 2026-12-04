/**
 * Shadowfax On-Demand Hyperlocal Delivery Integration Service
 * Supports:
 * - Serviceability & Cost Estimation
 * - Order Creation & Rider Dispatch
 * - Live Order Tracking & GPS
 * - Order Cancellation
 * - Webhook Status Mapping
 * - Sandbox / Staging & Production environments
 */

const getBaseUrl = (environment = 'sandbox') => {
  return environment === 'production'
    ? 'https://flash.shadowfax.in'
    : 'https://flash-staging.shadowfax.in';
};

/**
 * Normalizes status strings from Shadowfax webhooks and API
 */
const mapShadowfaxStatus = (sfxStatus = '') => {
  const s = String(sfxStatus).toLowerCase().trim();
  if (['allocating', 'order_created', 'created'].includes(s)) return 'allocating';
  if (['assigned', 'allotted', 'rider_assigned'].includes(s)) return 'assigned';
  if (['arrived_pickup', 'reached_store', 'reached_pickup'].includes(s)) return 'arrived_pickup';
  if (['picked_up', 'out_for_delivery', 'in_transit'].includes(s)) return 'picked_up';
  if (['delivered', 'completed', 'successful'].includes(s)) return 'delivered';
  if (['cancelled', 'rejected', 'failed', 'returned'].includes(s)) return 'cancelled';
  return 'allocating';
};

/**
 * 1. Check Serviceability between Crunch Republic pickup & customer delivery address
 */
const checkServiceability = async ({ pickupLat, pickupLng, deliveryLat, deliveryLng, pincode, restaurant }) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'sandbox';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  // If no API key is provided, provide graceful fallback simulation so testing works smoothly
  if (!apiKey) {
    return {
      serviceable: true,
      simulated: true,
      estimatedDeliveryFee: 45,
      estimatedMinutes: 30,
      message: 'Shadowfax simulated response (Add API Key in Profile Settings to connect live).'
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/v3/orders/serviceability/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Token ${apiKey}`
      },
      body: JSON.stringify({
        pickup_latitude: pickupLat || restaurant?.shadowfaxStoreLocation?.latitude || 28.6139,
        pickup_longitude: pickupLng || restaurant?.shadowfaxStoreLocation?.longitude || 77.2090,
        drop_latitude: deliveryLat,
        drop_longitude: deliveryLng,
        drop_pincode: pincode
      })
    });

    const data = await response.json();
    return {
      serviceable: data.serviceable !== false,
      estimatedDeliveryFee: data.delivery_fee || data.cost || 50,
      estimatedMinutes: data.eta || 35,
      raw: data
    };
  } catch (error) {
    console.error('Shadowfax checkServiceability error:', error.message);
    return {
      serviceable: true,
      estimatedDeliveryFee: 50,
      estimatedMinutes: 35,
      error: error.message
    };
  }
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
    message: 'Simulated dispatch successful (Sandbox mode). Switch Shadowfax to Production with a live API key in Cafe Settings to book real riders.',
  };
};

/**
 * 2. Dispatch / Create an On-Demand Delivery Order with Shadowfax
 */
const createDeliveryOrder = async (order, restaurant) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'sandbox';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  const pickup = restaurant?.shadowfaxStoreLocation || {};
  const clientOrderId = `CR-${order._id.toString().slice(-6).toUpperCase()}-${Date.now().toString().slice(-4)}`;

  // In sandbox mode (or when no API key is configured), simulate dispatch because flash-staging.shadowfax.in is offline
  if (!apiKey || env !== 'production') {
    return buildSimulatedDispatch(clientOrderId);
  }

  const payload = {
    order_details: {
      client_order_id: clientOrderId,
      order_value: order.grandTotal || order.subtotal || 100,
      paid: order.paymentStatus === 'paid',
      payment_mode: order.paymentStatus === 'paid' ? 'Prepaid' : 'COD'
    },
    pickup_details: {
      name: restaurant.name || 'Crunch Republic',
      contact_number: pickup.contactNumber || restaurant.contactNumber || '+91 98765 43210',
      address_line_1: pickup.address || restaurant.address || 'Main Cafe Street, Near City Center',
      city: pickup.city || 'Delhi',
      state: pickup.state || 'Delhi',
      pincode: pickup.pincode || '110001',
      latitude: pickup.latitude || 28.6139,
      longitude: pickup.longitude || 77.2090
    },
    delivery_details: {
      name: order.customerName,
      contact_number: order.customerMobile,
      address_line_1: order.deliveryDetails?.address || order.deliveryAddress || 'Customer Address',
      landmark: order.deliveryDetails?.landmark || order.deskNumber || '',
      city: order.deliveryDetails?.city || pickup.city || 'Delhi',
      pincode: order.deliveryDetails?.pincode || pickup.pincode || '110001',
      latitude: order.deliveryDetails?.latitude || undefined,
      longitude: order.deliveryDetails?.longitude || undefined
    },
    order_items: (order.items || []).map(item => ({
      name: item.name,
      price: item.price,
      quantity: item.quantity
    }))
  };

  try {
    const response = await fetch(`${baseUrl}/api/v3/orders/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Token ${apiKey}`
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json();
    console.log('Shadowfax order create response:', data);

    if (response.ok && (data.sfx_order_id || data.order_id || data.success)) {
      const sfxOrderId = data.sfx_order_id || data.order_id || data.data?.sfx_order_id;
      return {
        success: true,
        sfxOrderId,
        clientOrderId,
        status: mapShadowfaxStatus(data.status || 'allocating'),
        trackingUrl: data.tracking_url || `https://flash.shadowfax.in/track/${sfxOrderId}`,
        riderName: data.rider_name || '',
        riderPhone: data.rider_contact || '',
        deliveryFee: data.delivery_fee || 50,
        raw: data
      };
    } else {
      return {
        success: false,
        message: data.message || data.error || 'Failed to dispatch order with Shadowfax',
        raw: data
      };
    }
  } catch (error) {
    console.error('Shadowfax createDeliveryOrder network error:', error.message, error.cause?.code || '');
    return {
      success: false,
      message: `Shadowfax network error (${error.cause?.code || error.message}). Check Shadowfax API key & environment in Cafe Settings.`
    };
  }
};

/**
 * 3. Fetch latest Shadowfax Order Tracking & Rider Info
 */
const getDeliveryStatus = async (sfxOrderId, restaurant) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'sandbox';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  if (!apiKey || env !== 'production' || sfxOrderId.startsWith('SFX-MOCK-')) {
    return {
      success: true,
      simulated: true,
      sfxOrderId,
      status: 'assigned',
      riderName: 'Vikram Singh (Shadowfax Rider)',
      riderPhone: '+91 98765 43210',
      trackingUrl: `https://flash.shadowfax.in/track/${sfxOrderId}`,
      estimatedDeliveryTime: new Date(Date.now() + 25 * 60 * 1000)
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/v3/orders/${sfxOrderId}/`, {
      method: 'GET',
      headers: {
        'Authorization': `Token ${apiKey}`
      }
    });

    const data = await response.json();
    if (response.ok) {
      return {
        success: true,
        sfxOrderId,
        status: mapShadowfaxStatus(data.status),
        riderName: data.rider_name || data.delivery_executive?.name || '',
        riderPhone: data.rider_contact || data.delivery_executive?.phone || '',
        riderLatitude: data.rider_latitude || data.delivery_executive?.latitude,
        riderLongitude: data.rider_longitude || data.delivery_executive?.longitude,
        trackingUrl: data.tracking_url || `https://flash.shadowfax.in/track/${sfxOrderId}`,
        raw: data
      };
    } else {
      return {
        success: false,
        message: data.message || 'Unable to fetch Shadowfax tracking details'
      };
    }
  } catch (error) {
    return { success: false, message: error.message };
  }
};

/**
 * 4. Cancel Shadowfax Delivery
 */
const cancelDeliveryOrder = async (sfxOrderId, reason = 'Customer cancelled', restaurant) => {
  const env = restaurant?.shadowfaxEnvironment || process.env.SHADOWFAX_ENV || 'sandbox';
  const apiKey = restaurant?.shadowfaxApiKey || process.env.SHADOWFAX_API_KEY;
  const baseUrl = getBaseUrl(env);

  if (!apiKey || env !== 'production' || sfxOrderId.startsWith('SFX-MOCK-')) {
    return {
      success: true,
      simulated: true,
      sfxOrderId,
      status: 'cancelled',
      message: 'Shadowfax order cancelled successfully (Simulated).'
    };
  }

  try {
    const response = await fetch(`${baseUrl}/api/v3/orders/${sfxOrderId}/cancel/`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Token ${apiKey}`
      },
      body: JSON.stringify({ reason })
    });

    const data = await response.json();
    return {
      success: response.ok,
      status: 'cancelled',
      message: data.message || 'Shadowfax delivery cancelled successfully'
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
  cancelDeliveryOrder
};
