import React, { useState, useEffect, useMemo } from 'react';
import Navbar from '../components/Navbar';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import {
  Users,
  Search,
  MessageCircle,
  Download,
  RefreshCw,
  UserPlus,
  TrendingUp,
  IndianRupee,
  Repeat,
  Tag,
  Trash2,
  Send,
  Loader2,
  CheckCircle2,
} from 'lucide-react';

const ONLINE_ORDER_URL = 'https://menu.thecrunchrepublic.com/?type=delivery';

const Customers = () => {
  const { token } = useAuth();
  const [customers, setCustomers] = useState([]);
  const [offers, setOffers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusBanner, setStatusBanner] = useState('');

  // Quick Add Customer
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [addingCustomer, setAddingCustomer] = useState(false);

  // Campaign / Offer Message Builder
  const [selectedOfferCode, setSelectedOfferCode] = useState('');
  const [campaignMessage, setCampaignMessage] = useState(
    `Hello from *Crunch Republic*! 🍔☕\n\nOrder online today & enjoy *20% OFF* on our full menu (Free delivery on ₹249+):\n👉 ${ONLINE_ORDER_URL}`
  );

  const fetchCustomersAndOffers = async () => {
    setLoading(true);
    try {
      const [custRes, offerRes] = await Promise.all([
        fetch('/api/customers', { headers: { Authorization: `Bearer ${token}` } }),
        fetch('/api/offers', { headers: { Authorization: `Bearer ${token}` } }),
      ]);
      const custJson = await custRes.json();
      const offerJson = await offerRes.json();
      if (custJson.success) setCustomers(custJson.data || []);
      if (offerJson.success) setOffers((offerJson.data || []).filter((o) => o.isActive));
    } catch (err) {
      console.error('Fetch customers error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) fetchCustomersAndOffers();
  }, [token]);

  const handleSyncFromOrders = async () => {
    setSyncing(true);
    setStatusBanner('');
    try {
      const res = await fetch('/api/customers/sync', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success) {
        setStatusBanner(json.message);
        await fetchCustomersAndOffers();
      }
    } catch (err) {
      console.error('Sync error:', err);
    } finally {
      setSyncing(false);
    }
  };

  const handleAddCustomer = async (e) => {
    e.preventDefault();
    const digits = newPhone.replace(/\D/g, '').slice(-10);
    if (digits.length !== 10) {
      alert('Please enter a valid 10-digit mobile number.');
      return;
    }
    setAddingCustomer(true);
    try {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          name: newName.trim() || 'Guest',
          phone: digits,
          channel: 'counter',
        }),
      });
      const json = await res.json();
      if (json.success) {
        setNewName('');
        setNewPhone('');
        setStatusBanner(`Customer +91 ${digits} saved to database.`);
        await fetchCustomersAndOffers();
      } else {
        alert(json.message || 'Could not save customer.');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setAddingCustomer(false);
    }
  };

  const handleDeleteCustomer = async (id, phone) => {
    if (!window.confirm(`Remove +91 ${phone} from customer database?`)) return;
    try {
      await fetch(`/api/customers/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      setCustomers((prev) => prev.filter((c) => c._id !== id));
    } catch (err) {
      console.error(err);
    }
  };

  const applyOfferTemplate = (offer) => {
    setSelectedOfferCode(offer.code);
    const discountText =
      offer.discountType === 'percentage'
        ? `${offer.discountValue}% OFF`
        : `Flat ₹${offer.discountValue} OFF`;
    setCampaignMessage(
      `Special Offer from *Crunch Republic*! 🎉\n\n${offer.title} (*${discountText}*)\nUse Code: *${offer.code}*${
        offer.minOrderValue ? ` on orders above ₹${offer.minOrderValue}` : ''
      }\n\nOrder Online Now (Plus 20% OFF Menu):\n👉 ${ONLINE_ORDER_URL}`
    );
  };

  const sendWhatsAppToCustomer = (cust) => {
    const personalized = campaignMessage.replace(/Hello/i, `Hi ${cust.name || 'Friend'}`);
    window.open(
      `https://wa.me/91${cust.phone}?text=${encodeURIComponent(personalized)}`,
      '_blank',
      'noopener,noreferrer'
    );
  };

  const handleExportCsv = () => {
    if (customers.length === 0) return;
    const header = 'Name,Phone,Total Orders,Total Spend,Last Channel,Last Order Date\n';
    const rows = customers
      .map((c) =>
        [
          `"${(c.name || 'Guest').replace(/"/g, '""')}"`,
          `91${c.phone}`,
          c.totalOrders || 0,
          Number(c.totalSpend || 0).toFixed(2),
          c.lastChannel || '',
          c.lastOrderAt ? new Date(c.lastOrderAt).toLocaleDateString('en-IN') : '',
        ].join(',')
      )
      .join('\n');

    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Crunch_Republic_Customers_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        (c.name && c.name.toLowerCase().includes(q)) ||
        (c.phone && c.phone.includes(q)) ||
        (c.lastAddress && c.lastAddress.toLowerCase().includes(q))
    );
  }, [customers, searchQuery]);

  const stats = useMemo(() => {
    const total = customers.length;
    const repeat = customers.filter((c) => (c.totalOrders || 0) >= 2).length;
    const spend = customers.reduce((sum, c) => sum + (Number(c.totalSpend) || 0), 0);
    return { total, repeat, spend };
  }, [customers]);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-slate-50 text-slate-800">
      <Sidebar />
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <Navbar title="Customers CRM & WhatsApp Offers" />

        <main className="flex-1 overflow-y-auto p-6 sm:p-8 space-y-6">
          {statusBanner && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center justify-between">
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                {statusBanner}
              </span>
              <button onClick={() => setStatusBanner('')} className="text-[11px] underline">
                Dismiss
              </button>
            </div>
          )}

          {/* KPI Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-white border border-slate-200/70 p-5 rounded-2xl shadow-soft flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Total Customers
                </span>
                <p className="text-2xl font-black text-slate-900 mt-1">{stats.total}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-brand-50 text-brand-600 border border-brand-100 flex items-center justify-center">
                <Users className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200/70 p-5 rounded-2xl shadow-soft flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Repeat Buyers (2+)
                </span>
                <p className="text-2xl font-black text-slate-900 mt-1">{stats.repeat}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
                <Repeat className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200/70 p-5 rounded-2xl shadow-soft flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Total Customer Spend
                </span>
                <p className="text-2xl font-black text-slate-900 mt-1">₹{stats.spend.toFixed(0)}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-100 flex items-center justify-center">
                <IndianRupee className="w-5 h-5" />
              </div>
            </div>

            <div className="bg-white border border-slate-200/70 p-5 rounded-2xl shadow-soft flex items-center justify-between">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Active Promo Offers
                </span>
                <p className="text-2xl font-black text-slate-900 mt-1">{offers.length}</p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                <TrendingUp className="w-5 h-5" />
              </div>
            </div>
          </div>

          {/* Bulk Offer & WhatsApp Campaign Builder + Quick Add */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8 bg-white border border-slate-200/70 rounded-2xl p-5 shadow-soft space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <MessageCircle className="w-4.5 h-4.5 text-emerald-600" />
                  <h2 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">
                    WhatsApp Offer & Online Link Broadcaster
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={handleSyncFromOrders}
                    disabled={syncing}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                    <span>{syncing ? 'Syncing...' : 'Sync Past Orders'}</span>
                  </button>
                  <button
                    onClick={handleExportCsv}
                    disabled={customers.length === 0}
                    className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export CSV ({customers.length})</span>
                  </button>
                </div>
              </div>

              {offers.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[10px] font-bold uppercase text-slate-400 mr-1 flex items-center gap-1">
                    <Tag className="w-3 h-3" /> Load Offer:
                  </span>
                  {offers.map((offer) => (
                    <button
                      key={offer._id}
                      type="button"
                      onClick={() => applyOfferTemplate(offer)}
                      className={`px-2.5 py-1 rounded-lg text-[10px] font-extrabold border transition cursor-pointer ${
                        selectedOfferCode === offer.code
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                      }`}
                    >
                      {offer.code} ({offer.discountType === 'percentage' ? `${offer.discountValue}%` : `₹${offer.discountValue}`})
                    </button>
                  ))}
                </div>
              )}

              <textarea
                rows={4}
                value={campaignMessage}
                onChange={(e) => setCampaignMessage(e.target.value)}
                className="w-full p-3 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-800 font-medium focus:outline-none focus:border-emerald-500"
              />
              <p className="text-[11px] text-slate-400">
                Click <strong>Send Offer</strong> on any customer below to open WhatsApp with this message pre-filled, or click <strong>Export CSV</strong> to upload all numbers to a WhatsApp Business Broadcast list.
              </p>
            </div>

            {/* Quick Add Customer */}
            <div className="lg:col-span-4 bg-white border border-slate-200/70 rounded-2xl p-5 shadow-soft flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4.5 h-4.5 text-brand-600" />
                  <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">
                    Add Customer Number
                  </h3>
                </div>
                <p className="text-[11px] text-slate-400">
                  Customers who share their phone on Online, Shop QR, or Counter POS orders are saved automatically.
                </p>

                <form onSubmit={handleAddCustomer} className="space-y-2.5 pt-1">
                  <input
                    type="text"
                    placeholder="Customer Name"
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                  />
                  <input
                    type="tel"
                    maxLength={10}
                    required
                    placeholder="10-digit WhatsApp Number *"
                    value={newPhone}
                    onChange={(e) => setNewPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl font-mono font-bold focus:outline-none focus:border-brand-500"
                  />
                  <button
                    type="submit"
                    disabled={addingCustomer}
                    className="w-full py-2.5 bg-brand-600 hover:bg-brand-700 text-white rounded-xl text-xs font-extrabold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                  >
                    {addingCustomer ? 'Saving...' : 'Save Customer'}
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Customer Directory Table */}
          <div className="bg-white border border-slate-200/70 rounded-2xl p-5 shadow-soft space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h3 className="text-sm font-extrabold text-slate-900 uppercase tracking-tight">
                Customer Directory ({filteredCustomers.length})
              </h3>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search name, phone, or address..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-brand-500"
                />
              </div>
            </div>

            {loading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-slate-400 text-xs font-bold">
                <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                <span>Loading customer database...</span>
              </div>
            ) : filteredCustomers.length === 0 ? (
              <div className="py-12 text-center text-slate-400 text-xs font-medium">
                No customers found yet. Customers with phone numbers from Counter POS, Shop QR, or Online orders appear here automatically.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] font-black uppercase tracking-wider text-slate-400">
                      <th className="py-3 px-2">Customer</th>
                      <th className="py-3 px-2">WhatsApp / Phone</th>
                      <th className="py-3 px-2">Orders</th>
                      <th className="py-3 px-2">Total Spend</th>
                      <th className="py-3 px-2">Last Channel</th>
                      <th className="py-3 px-2">Last Visit</th>
                      <th className="py-3 px-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredCustomers.map((cust) => (
                      <tr key={cust._id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-2">
                          <div className="font-bold text-slate-900">{cust.name || 'Guest'}</div>
                          {cust.lastAddress && (
                            <div className="text-[10px] text-slate-400 truncate max-w-[200px]">
                              {cust.lastAddress}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-2 font-mono font-bold text-slate-700">
                          +91 {cust.phone}
                        </td>
                        <td className="py-3 px-2 font-bold text-slate-700">{cust.totalOrders || 0}</td>
                        <td className="py-3 px-2 font-black text-emerald-700 font-mono">
                          ₹{Number(cust.totalSpend || 0).toFixed(0)}
                        </td>
                        <td className="py-3 px-2">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-slate-100 text-slate-700">
                            {(cust.lastChannel || 'counter').replace('_', ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-2 text-slate-500">
                          {cust.lastOrderAt ? new Date(cust.lastOrderAt).toLocaleDateString('en-IN') : '-'}
                        </td>
                        <td className="py-3 px-2 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => sendWhatsAppToCustomer(cust)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold flex items-center gap-1 cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              <span>Send Offer</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomer(cust._id, cust.phone)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Remove customer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
};

export default Customers;
