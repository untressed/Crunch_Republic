import React, { useState, useEffect } from 'react';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import Modal from '../components/Modal';
import InvoiceModal from '../components/InvoiceModal';
import CustomDropdown from '../components/CustomDropdown';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { 
  Clock, 
  Check, 
  Utensils, 
  Smartphone, 
  Loader2, 
  Inbox,
  User,
  Printer,
  QrCode,
  Banknote,
  BellRing,
  X,
  CreditCard,
  CheckCircle2,
  DollarSign,
  Receipt,
  Filter,
  Building2,
  Building,
  Truck,
  Bike,
  Navigation,
  MapPin,
  RefreshCw
} from 'lucide-react';

const Orders = () => {
  const { token } = useAuth();
  const { socket, acknowledgeAlert } = useSocket();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);

  // Active view filter: 'pipeline' | 'all' | 'pending_payment' | 'paid'
  const [viewFilter, setViewFilter] = useState('pipeline');

  // Corporate vs Dine-In filter states
  const [orderTypeFilter, setOrderTypeFilter] = useState('all'); // 'all' | 'dine_in' | 'company_delivery'
  const [selectedCompanyFilter, setSelectedCompanyFilter] = useState('all');
  const [companyStats, setCompanyStats] = useState([]);
  const [companiesList, setCompaniesList] = useState([]);

  // Detail Modal states
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState(null);

  // Real-time in-app Bill Request Notification banner (No alert box!)
  const [billNotification, setBillNotification] = useState(null);

  // Dispatching & live tracking state for Shadowfax
  const [dispatchingOrderId, setDispatchingOrderId] = useState(null);
  const [trackingOrderId, setTrackingOrderId] = useState(null);

  // Invoice Modal states
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceData, setInvoiceData] = useState(null);
  const [invoiceLoading, setInvoiceLoading] = useState(false);

  // Fetch all orders
  const fetchOrders = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/orders', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await response.json();
      if (data.success) {
        setOrders(data.data);
      }
    } catch (error) {
      console.error('Fetch orders error:', error);
    } finally {
      setLoading(false);
    }
  };

  // Fetch company stats & registered company profiles
  const fetchCompanyData = async () => {
    try {
      const [statsRes, compRes] = await Promise.all([
        fetch('/api/orders/company-stats', { headers: { 'Authorization': `Bearer ${token}` } }),
        fetch('/api/restaurant/companies', { headers: { 'Authorization': `Bearer ${token}` } })
      ]);
      const statsJson = await statsRes.json();
      const compJson = await compRes.json();
      if (statsJson.success) setCompanyStats(statsJson.data || []);
      if (compJson.success) setCompaniesList(compJson.data || []);
    } catch (e) {
      console.error('Error fetching company data:', e);
    }
  };

  useEffect(() => {
    if (token) {
      fetchOrders();
      fetchCompanyData();
    }
  }, [token]);

  // Sockets listener
  useEffect(() => {
    if (socket) {
      socket.on('new_order', (newOrder) => {
        setOrders((prev) => (prev.some((o) => o._id === newOrder._id) ? prev : [newOrder, ...prev]));
      });

      socket.on('order_status_updated', (updatedOrder) => {
        setOrders((prev) => prev.map(o => o._id === updatedOrder._id ? updatedOrder : o));
        setSelectedOrder((curr) => curr?._id === updatedOrder._id ? updatedOrder : curr);
      });

      socket.on('order_payment_updated', (updatedOrder) => {
        setOrders((prev) => prev.map(o => o._id === updatedOrder._id ? updatedOrder : o));
        setSelectedOrder((curr) => curr?._id === updatedOrder._id ? updatedOrder : curr);
      });

      // Real-time Shadowfax delivery updates
      socket.on('delivery_updated', (deliveryData) => {
        setOrders((prev) => prev.map(o => {
          if (o._id === deliveryData.orderId) {
            return {
              ...o,
              shadowfax: {
                ...o.shadowfax,
                ...deliveryData.shadowfax
              }
            };
          }
          return o;
        }));
        setSelectedOrder((curr) => {
          if (curr?._id === deliveryData.orderId) {
            return {
              ...curr,
              shadowfax: {
                ...curr.shadowfax,
                ...deliveryData.shadowfax
              }
            };
          }
          return curr;
        });
      });

      // Seamless In-App Notification replacing alert()
      socket.on('table_bill_requested', (billData) => {
        setBillNotification({
          tableNumber: billData.tableNumber,
          paymentMethod: billData.paymentMethod || 'cash',
          grandTotal: billData.grandTotal,
          subtotal: billData.subtotal,
          timestamp: new Date(),
        });
        fetchOrders();
      });
    }

    return () => {
      if (socket) {
        socket.off('new_order');
        socket.off('order_status_updated');
        socket.off('order_payment_updated');
        socket.off('delivery_updated');
        socket.off('table_bill_requested');
      }
    };
  }, [socket]);

  // Update kitchen order status API
  const handleUpdateStatus = async (orderId, newStatus) => {
    try {
      const response = await fetch(`/api/orders/${orderId}/status`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await response.json();
      if (data.success) {
        acknowledgeAlert(orderId);
        setOrders(prev => prev.map(o => o._id === orderId ? { ...o, status: newStatus } : o));
        if (selectedOrder?._id === orderId) {
          setSelectedOrder(prev => ({ ...prev, status: newStatus }));
        }
      }
    } catch (error) {
      console.error('Error updating order status:', error);
    }
  };

  // Update order payment status (e.g. cash collected or UPI received)
  const handleUpdatePayment = async (orderId, paymentStatus = 'paid', paymentMethod = 'cash') => {
    try {
      const response = await fetch(`/api/orders/${orderId}/payment`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({ 
          paymentStatus, 
          paymentMethod,
          transactionId: `${paymentMethod.toUpperCase()}-` + Date.now().toString().slice(-6)
        }),
      });
      const data = await response.json();
      if (data.success) {
        setOrders(prev => prev.map(o => o._id === orderId ? { ...o, paymentStatus, paymentMethod } : o));
        if (selectedOrder?._id === orderId) {
          setSelectedOrder(prev => ({ ...prev, paymentStatus, paymentMethod }));
        }
        if (invoiceData?.orderId === orderId) {
          setInvoiceData(prev => ({ ...prev, paymentStatus, paymentMethod }));
        }
      }
    } catch (error) {
      console.error('Error updating payment:', error);
    }
  };

  // Open printable Tax Invoice for an order with embedded dynamic UPI QR
  const handleOpenInvoice = async (orderId) => {
    setInvoiceLoading(true);
    try {
      const res = await fetch(`/api/orders/${orderId}/invoice`);
      const json = await res.json();
      if (json.success) {
        setInvoiceData({
          restaurant: json.data.restaurant,
          invoiceNumber: `INV-${json.data.order._id?.slice(-6).toUpperCase()}`,
          date: json.data.order.createdAt,
          tableNumber: json.data.order.tableNumber,
          customerName: json.data.order.customerName,
          customerMobile: json.data.order.customerMobile,
          items: json.data.order.items,
          subtotal: json.data.billing.subtotal,
          discount: json.data.billing.discount || 0,
          deliveryFee: json.data.billing.deliveryFee || 0,
          cgst: json.data.billing.cgst,
          sgst: json.data.billing.sgst,
          taxAmount: json.data.billing.taxAmount,
          grandTotal: json.data.billing.grandTotal,
          paymentStatus: json.data.order.paymentStatus,
          paymentMethod: json.data.order.paymentMethod,
          upiQrCodeUrl: json.data.upiQrCodeUrl,
          orderId: json.data.order._id,
        });
        setInvoiceModalOpen(true);
      }
    } catch (err) {
      console.error('Failed to load invoice:', err);
    } finally {
      setInvoiceLoading(false);
    }
  };

  // Poll live Shadowfax status every 20s for active in-progress deliveries
  useEffect(() => {
    const activeDeliveryIds = orders
      .filter(
        (o) =>
          o.shadowfax?.sfxOrderId &&
          ['allocating', 'assigned', 'arrived_pickup', 'picked_up'].includes(o.shadowfax.status)
      )
      .map((o) => o._id);

    if (activeDeliveryIds.length === 0) return;

    const intervalId = setInterval(() => {
      activeDeliveryIds.forEach((id) => {
        handleTrackShadowfax(id, true);
      });
    }, 20000);

    return () => clearInterval(intervalId);
  }, [orders]);

  // Refresh live Shadowfax rider assignment & tracking status
  const handleTrackShadowfax = async (orderId, silent = false) => {
    if (!silent) setTrackingOrderId(orderId);
    try {
      const res = await fetch(`/api/delivery/shadowfax/track/${orderId}`);
      const json = await res.json();
      if (json.success && json.data) {
        setOrders((prev) =>
          prev.map((o) => (o._id === orderId ? { ...o, shadowfax: { ...o.shadowfax, ...json.data } } : o))
        );
        setSelectedOrder((curr) =>
          curr?._id === orderId ? { ...curr, shadowfax: { ...curr.shadowfax, ...json.data } } : curr
        );
      }
    } catch (err) {
      if (!silent) console.error('Shadowfax track error:', err);
    } finally {
      if (!silent) setTrackingOrderId(null);
    }
  };

  // Dispatch Shadowfax on-demand rider
  const handleDispatchShadowfax = async (orderId) => {
    setDispatchingOrderId(orderId);
    try {
      const res = await fetch(`/api/delivery/shadowfax/dispatch/${orderId}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });
      const data = await res.json();
      if (data.success) {
        setOrders(prev => prev.map(o => o._id === orderId ? data.data : o));
        if (selectedOrder?._id === orderId) {
          setSelectedOrder(data.data);
        }
      } else {
        alert(data.message || 'Failed to dispatch Shadowfax rider');
      }
    } catch (err) {
      console.error('Shadowfax dispatch error:', err);
      alert('Error connecting to delivery service');
    } finally {
      setDispatchingOrderId(null);
    }
  };

  const openDetailModal = (order) => {
    setSelectedOrder(order);
    setIsDetailOpen(true);
  };

  // Filter orders by orderType & company
  const typeFilteredOrders = orders.filter(o => {
    if (orderTypeFilter === 'dine_in') {
      if (o.orderType && o.orderType !== 'dine_in') return false;
    } else if (orderTypeFilter === 'company_delivery') {
      if (o.orderType !== 'company_delivery') return false;
    } else if (orderTypeFilter === 'delivery') {
      if (o.orderType !== 'delivery' && !(o.shadowfax?.sfxOrderId && o.shadowfax?.status !== 'unassigned')) return false;
    }
    if (selectedCompanyFilter !== 'all') {
      if (o.companyName !== selectedCompanyFilter) return false;
    }
    return true;
  });

  // Pipeline bucket lists (using typeFilteredOrders)
  const pendingOrders = typeFilteredOrders.filter(o => o.status === 'pending');
  const acceptedOrders = typeFilteredOrders.filter(o => o.status === 'accepted');
  const servedOrders = typeFilteredOrders.filter(o => o.status === 'served');

  // Filtered orders list for table views
  const filteredOrders = typeFilteredOrders.filter(o => {
    if (viewFilter === 'pending_payment') return o.paymentStatus !== 'paid';
    if (viewFilter === 'paid') return o.paymentStatus === 'paid';
    return true;
  });

  const renderOrderCard = (order) => {
    const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
    const taxable = Math.max(0, (order.subtotal || 0) - (order.discount || 0));
    const grandTotal = Number((order.grandTotal ?? (taxable + (order.deliveryFee || 0))).toFixed(2));
    const isPaid = order.paymentStatus === 'paid';
    const isCorporate = order.orderType === 'company_delivery';
    const isDirectDelivery = order.orderType === 'delivery';
    const isTakeaway = order.orderType === 'takeaway';
    const isCounter = order.orderType === 'counter' || order.source === 'pos_counter';
    const supportsShadowfax = isDirectDelivery || isCorporate;
    const hasShadowfax = !!order.shadowfax?.sfxOrderId;
    const sfxStatus = order.shadowfax?.status || 'unassigned';

    return (
      <div
        key={order._id}
        onClick={() => openDetailModal(order)}
        className="bg-white border border-slate-200/80 rounded-2xl p-4 hover:border-brand-500/50 hover:shadow-premium transition-all cursor-pointer flex flex-col gap-3 group relative overflow-hidden shadow-xs"
      >
        {/* Color bar indicator */}
        <div className={`absolute top-0 bottom-0 left-0 w-1.5 ${
          order.status === 'pending' ? 'bg-amber-500' : order.status === 'accepted' ? 'bg-blue-500' : 'bg-emerald-500'
        }`}></div>

        <div className="flex justify-between items-start pl-1">
          <div className="flex flex-col min-w-0 pr-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-sm font-black text-slate-800 tracking-tight truncate">
                {isDirectDelivery ? 'Delivery Order' : order.tableNumber}
              </span>
              {isCorporate ? (
                <span className="px-1.5 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 text-[9px] font-black uppercase flex items-center gap-0.5 shrink-0">
                  <Building2 className="w-2.5 h-2.5" />
                  Office Delivery
                </span>
              ) : isDirectDelivery ? (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-300 text-amber-900 text-[9px] font-black uppercase flex items-center gap-0.5 shrink-0">
                  <Bike className="w-2.5 h-2.5 text-amber-600" />
                  Shadowfax Flash
                </span>
              ) : isTakeaway ? (
                <span className="px-1.5 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[9px] font-black uppercase flex items-center gap-0.5 shrink-0">
                  Takeaway
                </span>
              ) : isCounter ? (
                <span className="px-1.5 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-purple-800 text-[9px] font-black uppercase flex items-center gap-0.5 shrink-0">
                  Counter POS {order.tokenNumber ? `• ${order.tokenNumber}` : ''}
                </span>
              ) : (
                <span className="px-1.5 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-700 text-[9px] font-black uppercase flex items-center gap-0.5 shrink-0">
                  <Utensils className="w-2.5 h-2.5" />
                  Dine-in
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-bold uppercase mt-0.5 truncate">
              <span>{order.customerName}</span>
              {order.deskNumber && (
                <span className="text-slate-600 font-extrabold truncate">📍 Desk: {order.deskNumber}</span>
              )}
              {isDirectDelivery && order.deliveryDetails?.city && (
                <span className="text-slate-600 font-extrabold truncate">📍 {order.deliveryDetails.city}</span>
              )}
            </div>
          </div>

          <div className="text-right shrink-0">
            <span className="text-sm font-black text-brand-600">₹{grandTotal.toFixed(2)}</span>
            <div className="text-[9px] text-slate-400 font-semibold">incl. GST</div>
          </div>
        </div>

        {/* Payment Status Badges */}
        <div className="flex items-center justify-between pl-1 text-[10px] font-bold">
          <span className={`px-2 py-0.5 rounded-lg uppercase tracking-wider font-extrabold flex items-center gap-1 ${
            isPaid 
              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
              : 'bg-amber-50 text-amber-700 border border-amber-200'
          }`}>
            {isPaid ? <CheckCircle2 className="w-3 h-3 text-emerald-600" /> : <Clock className="w-3 h-3 text-amber-600" />}
            <span>{isPaid ? `PAID (${order.paymentMethod === 'online_cashfree' ? 'ONLINE' : (order.paymentMethod?.toUpperCase() || 'UPI')})` : `PENDING (${order.paymentMethod === 'cash' ? 'CASH' : 'ONLINE / UPI'})`}</span>
          </span>

          <span className="text-slate-400 font-medium">
            {new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </span>
        </div>

        {/* Shadowfax Delivery Box (If Direct or Corporate Delivery Order) */}
        {supportsShadowfax && (
          <div className="pl-1">
            {hasShadowfax && sfxStatus !== 'unassigned' ? (
              <div className="bg-amber-50/70 border border-amber-200/80 rounded-xl p-2.5 text-[10px] space-y-1.5">
                <div className="flex items-center justify-between gap-2 font-bold">
                  <span className="flex items-center gap-1.5 text-amber-950 font-black truncate">
                    <Bike className={`w-3.5 h-3.5 text-amber-600 shrink-0 ${sfxStatus === 'allocating' ? 'animate-pulse' : ''}`} />
                    {order.shadowfax.riderName || 'Assigning Rider...'}
                  </span>
                  <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full shrink-0 ${
                    sfxStatus === 'delivered' ? 'bg-emerald-100 text-emerald-800' :
                    sfxStatus === 'picked_up' ? 'bg-blue-100 text-blue-800' :
                    sfxStatus === 'assigned' || sfxStatus === 'arrived_pickup' ? 'bg-indigo-100 text-indigo-800' :
                    sfxStatus === 'cancelled' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {sfxStatus === 'allocating'
                      ? 'Finding Rider'
                      : sfxStatus === 'assigned'
                        ? 'Rider Assigned'
                        : sfxStatus === 'arrived_pickup'
                          ? 'At Store'
                          : sfxStatus === 'picked_up'
                            ? 'Out for Delivery'
                            : sfxStatus.replace('_', ' ')}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[9px] text-slate-500 font-mono">
                  <span>SFX ID: {order.shadowfax.sfxOrderId}</span>
                </div>

                {order.shadowfax.riderPhone && (
                  <div className="text-slate-600 text-[10px] font-medium flex items-center gap-1">
                    <Smartphone className="w-2.5 h-2.5 text-slate-400" />
                    Rider Phone:{' '}
                    <a
                      href={`tel:${order.shadowfax.riderPhone}`}
                      onClick={(e) => e.stopPropagation()}
                      className="font-mono font-bold text-slate-900 underline"
                    >
                      {order.shadowfax.riderPhone}
                    </a>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  {order.shadowfax.trackingUrl ? (
                    <a
                      href={order.shadowfax.trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-amber-800 font-extrabold hover:text-amber-950 hover:underline"
                    >
                      <Navigation className="w-2.5 h-2.5 text-amber-600" />
                      Live GPS Map ↗
                    </a>
                  ) : (
                    <span />
                  )}

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleTrackShadowfax(order._id);
                    }}
                    disabled={trackingOrderId === order._id}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white border border-amber-300 text-amber-900 font-bold hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-2.5 h-2.5 ${trackingOrderId === order._id ? 'animate-spin' : ''}`} />
                    <span>{trackingOrderId === order._id ? 'Checking...' : 'Refresh Rider'}</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDispatchShadowfax(order._id);
                }}
                disabled={dispatchingOrderId === order._id}
                className="w-full py-2 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-black rounded-xl text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-xs transition-all disabled:opacity-60"
              >
                {dispatchingOrderId === order._id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Bike className="w-3.5 h-3.5" />
                )}
                <span>{dispatchingOrderId === order._id ? 'Connecting to Shadowfax...' : '🚀 Dispatch Shadowfax Rider'}</span>
              </button>
            )}
          </div>
        )}

        {/* Item count & Quick actions */}
        <div className="flex justify-between items-center pl-1 border-t border-slate-100 pt-2.5 text-[10px] text-slate-400 font-bold">
          <span>{totalItems} {totalItems === 1 ? 'item' : 'items'}</span>

          <button
            onClick={(e) => {
              e.stopPropagation();
              handleOpenInvoice(order._id);
            }}
            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg flex items-center gap-1 transition-colors"
            title="Print Tax Bill with embedded Payment QR"
          >
            <Printer className="w-3 h-3 text-brand-600" />
            <span>Print Bill & QR</span>
          </button>
        </div>

        {/* Pipeline action buttons */}
        <div className="flex gap-1.5 pl-1 mt-0.5">
          {order.status === 'pending' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleUpdateStatus(order._id, 'accepted');
              }}
              className="flex-1 py-1.5 bg-brand-600 hover:bg-brand-500 text-white font-bold rounded-xl text-[10px] uppercase tracking-wider transition-colors flex items-center justify-center gap-1 shadow-sm"
            >
              <Check className="w-3 h-3" />
              <span>Accept</span>
            </button>
          )}

          {order.status === 'accepted' && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleUpdateStatus(order._id, 'served');
              }}
              className="flex-1 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-[10px] uppercase tracking-wider transition-colors flex items-center justify-center gap-1 shadow-sm"
            >
              <Check className="w-3 h-3" />
              <span>{supportsShadowfax ? 'Mark Dispatched / Complete' : 'Mark Served'}</span>
            </button>
          )}

          {/* Quick Collect Cash Action */}
          {!isPaid && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                handleUpdatePayment(order._id, 'paid', 'cash');
              }}
              className="py-1.5 px-2 bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 font-extrabold rounded-xl text-[10px] uppercase tracking-wider transition-colors flex items-center justify-center gap-1"
              title="Collect Cash from customer"
            >
              <Banknote className="w-3 h-3 text-amber-600" />
              <span>Collect Cash</span>
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-800">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Navbar title="Orders & Billing Management" />

        <main className="flex-1 overflow-hidden p-6 sm:p-8 flex flex-col gap-4">
          
          {/* 1. SEAMLESS IN-APP BILL REQUEST NOTIFICATION BANNER */}
          {billNotification && (
            <div className="shrink-0 bg-gradient-to-r from-amber-500 to-amber-600 text-white px-5 py-3 rounded-2xl flex items-center justify-between shadow-lg shadow-amber-500/15 animate-slide-up border border-amber-400">
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
                  <BellRing className="w-4 h-4 text-white animate-bounce" />
                </div>
                <div className="min-w-0">
                  <div className="font-black text-sm flex items-center gap-2 flex-wrap">
                    <span>Payment / Bill Requested at {billNotification.tableNumber}!</span>
                    <span className="text-[10px] uppercase bg-black/20 px-2 py-0.5 rounded-full font-bold">
                      {billNotification.paymentMethod === 'cash' ? 'Cash Collection' : 'Online UPI'}
                    </span>
                  </div>
                  <div className="text-xs text-amber-100">
                    Grand Total: ₹{billNotification.grandTotal?.toFixed(2)} • Hand over printed bill with QR or collect cash
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 ml-4">
                <button
                  onClick={() => {
                    const match = orders.find(o => o.tableNumber === billNotification.tableNumber);
                    if (match) {
                      handleOpenInvoice(match._id);
                    }
                    setBillNotification(null);
                  }}
                  className="px-3 py-1.5 bg-white text-amber-900 rounded-xl text-xs font-black uppercase tracking-wider hover:bg-amber-50 transition-colors shadow-xs"
                >
                  Print Bill & QR
                </button>
                <button
                  onClick={() => setBillNotification(null)}
                  className="w-7 h-7 rounded-xl hover:bg-white/20 flex items-center justify-center text-white transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* 2. SUBHEADER FILTER CONTROLS */}
          <div className="shrink-0 space-y-3 bg-white border border-slate-200/60 p-3.5 rounded-2xl shadow-soft">
            <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-3">
              {/* Pipeline View Tabs */}
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-xl flex-wrap">
                <button
                  onClick={() => setViewFilter('pipeline')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    viewFilter === 'pipeline'
                      ? 'bg-white text-brand-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Utensils className="w-3.5 h-3.5" />
                  <span>Kitchen Board</span>
                </button>

                <button
                  onClick={() => setViewFilter('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    viewFilter === 'all'
                      ? 'bg-white text-brand-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Receipt className="w-3.5 h-3.5" />
                  <span>All Orders ({typeFilteredOrders.length})</span>
                </button>

                <button
                  onClick={() => setViewFilter('pending_payment')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    viewFilter === 'pending_payment'
                      ? 'bg-white text-amber-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <Clock className="w-3.5 h-3.5 text-amber-500" />
                  <span>Pending Payment ({typeFilteredOrders.filter(o => o.paymentStatus !== 'paid').length})</span>
                </button>

                <button
                  onClick={() => setViewFilter('paid')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all flex items-center gap-1.5 ${
                    viewFilter === 'paid'
                      ? 'bg-white text-emerald-600 shadow-xs'
                      : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span>Paid ({typeFilteredOrders.filter(o => o.paymentStatus === 'paid').length})</span>
                </button>
              </div>
            </div>

            {/* Order Channel & Company Filtering Controls */}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pt-2.5 border-t border-slate-100">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1">
                  <Filter className="w-3 h-3 text-slate-400" />
                  Channel:
                </span>

                {/* Dine-In vs Corporate Buttons */}
                <div className="flex items-center gap-1 bg-stone-100 p-0.5 rounded-xl">
                  <button
                    onClick={() => {
                      setOrderTypeFilter('all');
                      setSelectedCompanyFilter('all');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase transition-all ${
                      orderTypeFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    All Channels
                  </button>

                  <button
                    onClick={() => {
                      setOrderTypeFilter('dine_in');
                      setSelectedCompanyFilter('all');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase transition-all flex items-center gap-1 ${
                      orderTypeFilter === 'dine_in'
                        ? 'bg-white text-amber-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Utensils className="w-3 h-3 text-amber-600" />
                    <span>Dine-In Tables</span>
                  </button>

                  <button
                    onClick={() => {
                      setOrderTypeFilter('company_delivery');
                      setSelectedCompanyFilter('all');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase transition-all flex items-center gap-1 ${
                      orderTypeFilter === 'company_delivery'
                        ? 'bg-white text-indigo-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Building2 className="w-3 h-3 text-indigo-600" />
                    <span>Corporate Delivery</span>
                  </button>

                  <button
                    onClick={() => {
                      setOrderTypeFilter('delivery');
                      setSelectedCompanyFilter('all');
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold uppercase transition-all flex items-center gap-1 ${
                      orderTypeFilter === 'delivery'
                        ? 'bg-white text-amber-700 shadow-xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <Bike className="w-3 h-3 text-amber-600" />
                    <span>Shadowfax Delivery</span>
                  </button>
                </div>

                {/* Company Dropdown Filter */}
                <div className="flex items-center gap-1.5 ml-0 sm:ml-2">
                  <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
                    Company:
                  </span>
                  <CustomDropdown
                    options={[
                      { value: 'all', label: 'All Companies' },
                      ...companiesList.map((c) => ({ value: c.name, label: c.name })),
                    ]}
                    value={selectedCompanyFilter}
                    onChange={(val) => {
                      setSelectedCompanyFilter(val);
                      if (val !== 'all' && orderTypeFilter === 'dine_in') {
                        setOrderTypeFilter('company_delivery');
                      }
                    }}
                    fullWidth={false}
                    className="w-40"
                    size="xs"
                    variant="filter"
                  />
                </div>
              </div>

              {/* Quick Reset if filters active */}
              {(orderTypeFilter !== 'all' || selectedCompanyFilter !== 'all') && (
                <button
                  onClick={() => {
                    setOrderTypeFilter('all');
                    setSelectedCompanyFilter('all');
                  }}
                  className="text-[10px] uppercase font-bold text-rose-500 hover:text-rose-700 underline"
                >
                  Clear Filters
                </button>
              )}
            </div>

            {/* Corporate Volume Analytics Pills */}
            {companyStats.length > 0 && (
              <div className="pt-2 border-t border-slate-100 flex items-center gap-2 overflow-x-auto text-xs py-0.5">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400 shrink-0 flex items-center gap-1">
                  <Building2 className="w-3 h-3 text-indigo-600" />
                  Corporate Volume:
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  {companyStats.map((stat) => (
                    <div 
                      key={stat._id} 
                      onClick={() => {
                        setOrderTypeFilter('company_delivery');
                        setSelectedCompanyFilter(stat._id);
                      }}
                      className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer transition-all flex items-center gap-1.5 ${
                        selectedCompanyFilter === stat._id
                          ? 'bg-indigo-50 border-indigo-300 text-indigo-900 shadow-xs'
                          : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      <span className="font-extrabold">{stat._id}:</span>
                      <span className="text-slate-500 font-semibold">{stat.totalOrders} orders</span>
                      <span className="text-brand-600 font-black">₹{stat.totalRevenue.toFixed(0)}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* 3. PIPELINE BOARD OR LIST VIEW */}
          {loading ? (
            <div className="flex-1 flex flex-col items-center justify-center gap-2">
              <Loader2 className="w-7 h-7 animate-spin text-brand-500" />
              <span className="text-xs text-slate-400 font-semibold">Loading orders...</span>
            </div>
          ) : viewFilter === 'pipeline' ? (
            <div className="flex-1 grid grid-cols-1 lg:grid-cols-3 gap-6 overflow-hidden min-h-0">
              
              {/* Column 1: Incoming */}
              <div className="flex flex-col gap-3 overflow-hidden h-full">
                <div className="flex justify-between items-center bg-amber-50 border border-amber-200/60 p-3 rounded-2xl shrink-0">
                  <span className="text-xs font-black text-amber-700 uppercase tracking-wider flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-600" />
                    Incoming Approvals
                  </span>
                  <span className="w-5 h-5 rounded-md bg-amber-200/80 text-amber-800 flex items-center justify-center text-xs font-black">
                    {pendingOrders.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {pendingOrders.length === 0 ? (
                    <div className="h-full border border-dashed border-slate-200 rounded-2xl flex flex-col items-center justify-center p-6 text-center text-slate-400 bg-white/40">
                      <Inbox className="w-8 h-8 stroke-[1.2] mb-1.5 text-slate-300" />
                      <span className="text-[10px] font-bold uppercase tracking-wider">No pending orders</span>
                    </div>
                  ) : (
                    pendingOrders.map(renderOrderCard)
                  )}
                </div>
              </div>

              {/* Column 2: Kitchen */}
              <div className="flex flex-col gap-3 overflow-hidden h-full">
                <div className="flex justify-between items-center bg-blue-50 border border-blue-200/60 p-3 rounded-2xl shrink-0">
                  <span className="text-xs font-black text-blue-700 uppercase tracking-wider flex items-center gap-2">
                    <Utensils className="w-4 h-4 text-blue-600" />
                    Cooking in Kitchen
                  </span>
                  <span className="w-5 h-5 rounded-md bg-blue-200/80 text-blue-800 flex items-center justify-center text-xs font-black">
                    {acceptedOrders.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {acceptedOrders.length === 0 ? (
                    <div className="h-full border border-dashed border-slate-200 rounded-2xl flex flex-col items-center justify-center p-6 text-center text-slate-400 bg-white/40">
                      <Inbox className="w-8 h-8 stroke-[1.2] mb-1.5 text-slate-300" />
                      <span className="text-[10px] font-bold uppercase tracking-wider">Kitchen is idle</span>
                    </div>
                  ) : (
                    acceptedOrders.map(renderOrderCard)
                  )}
                </div>
              </div>

              {/* Column 3: Served */}
              <div className="flex flex-col gap-3 overflow-hidden h-full">
                <div className="flex justify-between items-center bg-emerald-50 border border-emerald-200/60 p-3 rounded-2xl shrink-0">
                  <span className="text-xs font-black text-emerald-700 uppercase tracking-wider flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600" />
                    Served at Table
                  </span>
                  <span className="w-5 h-5 rounded-md bg-emerald-200/80 text-emerald-800 flex items-center justify-center text-xs font-black">
                    {servedOrders.length}
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto space-y-3 pr-1">
                  {servedOrders.length === 0 ? (
                    <div className="h-full border border-dashed border-slate-200 rounded-2xl flex flex-col items-center justify-center p-6 text-center text-slate-400 bg-white/40">
                      <Inbox className="w-8 h-8 stroke-[1.2] mb-1.5 text-slate-300" />
                      <span className="text-[10px] font-bold uppercase tracking-wider">No tables served yet</span>
                    </div>
                  ) : (
                    servedOrders.map(renderOrderCard)
                  )}
                </div>
              </div>

            </div>
          ) : (
            /* LIST / TABLE VIEW FOR ALL / PENDING / PAID ORDERS */
            <div className="flex-1 bg-white border border-slate-200/80 rounded-2xl p-4 shadow-soft overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-400 font-black uppercase text-[10px] tracking-wider">
                    <th className="pb-3 pl-2">Table</th>
                    <th className="pb-3">Customer</th>
                    <th className="pb-3">Items Count</th>
                    <th className="pb-3">Grand Total</th>
                    <th className="pb-3">Kitchen Status</th>
                    <th className="pb-3">Payment Status</th>
                    <th className="pb-3 text-right pr-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredOrders.length === 0 ? (
                    <tr>
                      <td colSpan="7" className="py-12 text-center text-slate-400 font-bold">
                        No orders matching this filter.
                      </td>
                    </tr>
                  ) : (
                    filteredOrders.map((order) => {
                      const totalItems = order.items.reduce((sum, item) => sum + item.quantity, 0);
                      const taxable = Math.max(0, (order.subtotal || 0) - (order.discount || 0));
                      const grandTotal = Number((order.grandTotal ?? (taxable + (order.deliveryFee || 0))).toFixed(2)).toFixed(2);
                      const isPaid = order.paymentStatus === 'paid';

                      return (
                        <tr key={order._id} className="hover:bg-slate-50/60 transition-colors">
                          <td className="py-3.5 pl-2 font-black text-slate-900">{order.tableNumber}</td>
                          <td className="py-3.5">
                            <div className="flex flex-col">
                              <span className="font-bold text-slate-800">{order.customerName}</span>
                              <span className="text-[10px] text-slate-400">{order.customerMobile}</span>
                            </div>
                          </td>
                          <td className="py-3.5 font-bold text-slate-600">{totalItems} items</td>
                          <td className="py-3.5 font-black text-brand-600">₹{grandTotal}</td>
                          <td className="py-3.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              order.status === 'pending'
                                ? 'bg-amber-50 text-amber-700 border border-amber-200'
                                : order.status === 'accepted'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            }`}>
                              {order.status}
                            </span>
                          </td>
                          <td className="py-3.5">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                              isPaid
                                ? 'bg-emerald-100/70 text-emerald-800 border border-emerald-200'
                                : 'bg-amber-100/70 text-amber-800 border border-amber-200'
                            }`}>
                              {isPaid ? `PAID (${order.paymentMethod?.toUpperCase() || 'UPI'})` : `PENDING (${order.paymentMethod === 'cash' ? 'CASH' : 'UPI'})`}
                            </span>
                          </td>
                          <td className="py-3.5 text-right pr-2">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleOpenInvoice(order._id)}
                                className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-black uppercase flex items-center gap-1 transition-colors"
                              >
                                <Printer className="w-3 h-3 text-brand-600" />
                                <span>Print Bill</span>
                              </button>

                              {!isPaid && (
                                <button
                                  onClick={() => handleUpdatePayment(order._id, 'paid', 'cash')}
                                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-[10px] font-black uppercase flex items-center gap-1 transition-colors shadow-xs"
                                >
                                  <Check className="w-3 h-3" />
                                  <span>Mark Paid</span>
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}
        </main>
      </div>

      {/* 4. ORDER DETAIL DRAWER */}
      {selectedOrder && (
        <Modal
          isOpen={isDetailOpen}
          onClose={() => setIsDetailOpen(false)}
          title={`Order Management — ${selectedOrder.tableNumber}`}
        >
          <div className="space-y-5">
            
            {/* Customer & Payment Summary Card */}
            <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-3">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Guest Order Card</span>
                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                  selectedOrder.paymentStatus === 'paid'
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                    : 'bg-amber-100 text-amber-800 border border-amber-200'
                }`}>
                  {selectedOrder.paymentStatus === 'paid' ? 'PAID' : 'PAYMENT PENDING'}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Order Channel</span>
                  <span className="font-extrabold text-slate-800 flex items-center gap-1">
                    {selectedOrder.orderType === 'company_delivery' ? (
                      <>
                        <Building2 className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Corporate Delivery</span>
                      </>
                    ) : selectedOrder.orderType === 'delivery' ? (
                      <>
                        <Bike className="w-3.5 h-3.5 text-amber-600" />
                        <span>Direct Delivery (Shadowfax)</span>
                      </>
                    ) : selectedOrder.orderType === 'takeaway' ? (
                      <>
                        <Clock className="w-3.5 h-3.5 text-emerald-600" />
                        <span>Takeaway</span>
                      </>
                    ) : selectedOrder.orderType === 'counter' ? (
                      <>
                        <CreditCard className="w-3.5 h-3.5 text-purple-600" />
                        <span>Counter POS {selectedOrder.tokenNumber ? `(${selectedOrder.tokenNumber})` : ''}</span>
                      </>
                    ) : (
                      <>
                        <Utensils className="w-3.5 h-3.5 text-amber-600" />
                        <span>Dine-In Table</span>
                      </>
                    )}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">
                    {selectedOrder.orderType === 'company_delivery' 
                      ? 'Company & Desk' 
                      : selectedOrder.orderType === 'delivery'
                      ? 'Delivery Area / City'
                      : 'Table Number'}
                  </span>
                  <span className="font-black text-brand-600">
                    {selectedOrder.orderType === 'delivery' 
                      ? (selectedOrder.deliveryDetails?.city || 'Home Delivery') 
                      : selectedOrder.tableNumber}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Customer / Staff</span>
                  <span className="font-extrabold text-slate-800">{selectedOrder.customerName}</span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Mobile</span>
                  <span className="font-bold text-slate-700 flex items-center gap-1">
                    <Smartphone className="w-3.5 h-3.5 text-slate-400" />
                    {selectedOrder.customerMobile}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Payment Method</span>
                  <span className="font-black text-brand-600 uppercase">
                    {selectedOrder.paymentMethod || 'cash'}
                  </span>
                </div>

                <div>
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Ordered At</span>
                  <span className="font-medium text-slate-600">
                    {new Date(selectedOrder.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </div>
              </div>
            </div>

            {/* Direct Delivery & Shadowfax Rider Card (If Delivery or Corporate Order) */}
            {(selectedOrder.orderType === 'delivery' || selectedOrder.orderType === 'company_delivery') && (
              <div className="bg-amber-500/10 border border-amber-500/20 p-4 rounded-2xl space-y-3">
                <div className="flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <Bike className="w-4 h-4 text-amber-600" />
                    <span className="text-xs font-black uppercase text-amber-950">Shadowfax Hyperlocal Delivery</span>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                    selectedOrder.shadowfax?.status === 'delivered' ? 'bg-emerald-100 text-emerald-800' :
                    selectedOrder.shadowfax?.status === 'picked_up' ? 'bg-blue-100 text-blue-800' :
                    selectedOrder.shadowfax?.status === 'cancelled' ? 'bg-rose-100 text-rose-800' :
                    'bg-amber-100 text-amber-800'
                  }`}>
                    {selectedOrder.shadowfax?.status?.replace('_', ' ') || 'UNASSIGNED'}
                  </span>
                </div>

                {/* Delivery Address */}
                <div className="bg-white/80 p-3 rounded-xl border border-amber-200/50 space-y-1 text-xs">
                  <span className="text-[10px] font-bold text-slate-400 uppercase flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-amber-600" /> Delivery Destination:
                  </span>
                  <p className="font-bold text-slate-800">
                    {selectedOrder.deliveryDetails?.address || selectedOrder.deliveryAddress || selectedOrder.companyName || 'Address not provided'}
                  </p>
                  {(selectedOrder.deliveryDetails?.landmark || selectedOrder.deliveryDetails?.city || selectedOrder.deskNumber) && (
                    <p className="text-[11px] text-slate-600">
                      {[selectedOrder.deskNumber ? `Desk: ${selectedOrder.deskNumber}` : '', selectedOrder.deliveryDetails?.landmark, selectedOrder.deliveryDetails?.city, selectedOrder.deliveryDetails?.pincode].filter(Boolean).join(', ')}
                    </p>
                  )}
                  {selectedOrder.deliveryDetails?.latitude && selectedOrder.deliveryDetails?.longitude && (
                    <a
                      href={`https://www.google.com/maps?q=${selectedOrder.deliveryDetails.latitude},${selectedOrder.deliveryDetails.longitude}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-extrabold text-amber-700 hover:text-amber-900 hover:underline pt-1"
                    >
                      <Navigation className="w-3 h-3 text-amber-600" />
                      <span>View Customer Pin on Map ({Number(selectedOrder.deliveryDetails.latitude).toFixed(4)}, {Number(selectedOrder.deliveryDetails.longitude).toFixed(4)}) ↗</span>
                    </a>
                  )}
                </div>

                {/* Shadowfax Rider details */}
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="bg-white/80 p-2.5 rounded-xl border border-amber-200/50">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Rider Name</span>
                    <span className="font-extrabold text-slate-800">
                      {selectedOrder.shadowfax?.riderName || 'Not Assigned Yet'}
                    </span>
                  </div>

                  <div className="bg-white/80 p-2.5 rounded-xl border border-amber-200/50">
                    <span className="text-[10px] font-bold text-slate-400 uppercase block">Rider Contact</span>
                    <span className="font-extrabold text-slate-800 font-mono">
                      {selectedOrder.shadowfax?.riderPhone || '—'}
                    </span>
                  </div>
                </div>

                {/* Live tracking link and Dispatch Action */}
                <div className="flex items-center gap-2 pt-1">
                  {selectedOrder.shadowfax?.trackingUrl && (
                    <a
                      href={selectedOrder.shadowfax.trackingUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 py-2 px-3 bg-white hover:bg-slate-50 text-amber-900 border border-amber-300 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 transition-all shadow-xs"
                    >
                      <Navigation className="w-3.5 h-3.5 text-amber-600" />
                      <span>Live GPS Map</span>
                    </a>
                  )}

                  {(!selectedOrder.shadowfax?.status || selectedOrder.shadowfax.status === 'unassigned' || selectedOrder.shadowfax.status === 'failed') && (
                    <button
                      type="button"
                      onClick={() => handleDispatchShadowfax(selectedOrder._id)}
                      disabled={dispatchingOrderId === selectedOrder._id}
                      className="flex-1 py-2 px-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm transition-all disabled:opacity-50"
                    >
                      {dispatchingOrderId === selectedOrder._id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Bike className="w-3.5 h-3.5" />
                      )}
                      <span>{dispatchingOrderId === selectedOrder._id ? 'Dispatching...' : 'Dispatch Rider Now'}</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Dishes Checklist Table */}
            <div className="border border-slate-200 rounded-2xl overflow-hidden">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-black uppercase text-[10px]">
                    <th className="py-2.5 pl-4">Dish</th>
                    <th className="py-2.5 text-center">Qty</th>
                    <th className="py-2.5 text-right pr-4">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {selectedOrder.items?.map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-2.5 pl-4">
                        <div className="font-bold text-slate-800 flex items-center gap-1.5">
                          <span>{item.name}</span>
                          {item.isCombo && (
                            <span className="text-[9px] font-extrabold uppercase bg-amber-100 text-amber-800 px-1.5 py-0.2 rounded border border-amber-300">
                              Combo
                            </span>
                          )}
                        </div>
                        {item.comboBreakdown && (
                          <div className="text-[10px] text-amber-800 font-semibold mt-0.5">
                            ↳ Includes: {item.comboBreakdown}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-center font-bold text-slate-500">×{item.quantity}</td>
                      <td className="py-2.5 text-right pr-4 font-extrabold text-slate-800">
                        ₹{(item.price * item.quantity).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50/80 font-bold border-t border-slate-200">
                    <td className="py-2 pl-4 text-slate-500">Subtotal</td>
                    <td></td>
                    <td className="py-2 text-right pr-4">₹{selectedOrder.subtotal?.toFixed(2)}</td>
                  </tr>
                  {(selectedOrder.discount || 0) > 0 && (
                    <tr className="bg-emerald-50/60 font-bold text-emerald-700">
                      <td className="py-1.5 pl-4">Discount</td>
                      <td></td>
                      <td className="py-1.5 text-right pr-4">-₹{Number(selectedOrder.discount).toFixed(2)}</td>
                    </tr>
                  )}
                  <tr className="bg-slate-50/80 font-bold">
                    <td className="py-1.5 pl-4 text-slate-500">GST (5% Included)</td>
                    <td></td>
                    <td className="py-1.5 text-right pr-4">₹{(Math.max(0, (selectedOrder.subtotal || 0) - (selectedOrder.discount || 0)) - Math.max(0, (selectedOrder.subtotal || 0) - (selectedOrder.discount || 0)) / 1.05).toFixed(2)}</td>
                  </tr>
                  {(selectedOrder.deliveryFee || 0) > 0 && (
                    <tr className="bg-slate-50/80 font-bold">
                      <td className="py-1.5 pl-4 text-slate-600">Delivery Charge</td>
                      <td></td>
                      <td className="py-1.5 text-right pr-4">₹{Number(selectedOrder.deliveryFee).toFixed(2)}</td>
                    </tr>
                  )}
                  <tr className="bg-slate-100 font-black text-sm">
                    <td className="py-2.5 pl-4 uppercase text-slate-800">Grand Total</td>
                    <td></td>
                    <td className="py-2.5 text-right pr-4 text-brand-600">
                      ₹{Number(selectedOrder.grandTotal ?? (Math.max(0, (selectedOrder.subtotal || 0) - (selectedOrder.discount || 0)) + (selectedOrder.deliveryFee || 0))).toFixed(2)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Notes */}
            {selectedOrder.specialInstructions && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-mono">
                "{selectedOrder.specialInstructions}"
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => {
                    handleOpenInvoice(selectedOrder._id);
                    setIsDetailOpen(false);
                  }}
                  className="py-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-xs"
                >
                  <Printer className="w-4 h-4 text-brand-600" />
                  <span>Print Bill & QR</span>
                </button>

                {selectedOrder.paymentStatus !== 'paid' ? (
                  <button
                    onClick={() => {
                      handleUpdatePayment(selectedOrder._id, 'paid', 'cash');
                    }}
                    className="py-3 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-sm"
                  >
                    <Banknote className="w-4 h-4" />
                    <span>Collect Cash (Mark Paid)</span>
                  </button>
                ) : (
                  <div className="py-3 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-black uppercase tracking-wider flex items-center justify-center gap-1.5 text-center">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    <span>Payment Received</span>
                  </div>
                )}
              </div>

              {/* Status progression */}
              {selectedOrder.status === 'pending' && (
                <button
                  onClick={() => {
                    handleUpdateStatus(selectedOrder._id, 'accepted');
                    setIsDetailOpen(false);
                  }}
                  className="w-full py-3 bg-brand-600 hover:bg-brand-500 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  <span>Accept and Send to Kitchen</span>
                </button>
              )}

              {selectedOrder.status === 'accepted' && (
                <button
                  onClick={() => {
                    handleUpdateStatus(selectedOrder._id, 'served');
                    setIsDetailOpen(false);
                  }}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-xl text-xs uppercase tracking-wider transition-colors flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <Check className="w-4 h-4" />
                  <span>Mark Served at Table</span>
                </button>
              )}
            </div>

          </div>
        </Modal>
      )}

      {/* 5. PRINTABLE INVOICE MODAL WITH EMBEDDED DYNAMIC UPI QR */}
      <InvoiceModal
        isOpen={invoiceModalOpen}
        onClose={() => setInvoiceModalOpen(false)}
        invoiceData={invoiceData}
        isStaff={true}
        onMarkPaid={() => {
          if (invoiceData?.orderId) {
            handleUpdatePayment(invoiceData.orderId, 'paid', 'cash');
          }
        }}
      />

    </div>
  );
};

export default Orders;
