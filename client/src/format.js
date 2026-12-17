export const peso = (cents) =>
  '₱' + ((cents || 0) / 100).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// "12.5" -> 1250. Returns null for empty / invalid input.
export function toCents(value) {
  if (value === '' || value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}
export const fromCents = (cents) => (cents === null || cents === undefined ? '' : (cents / 100).toFixed(2));

export const qtyFormat = (n) => Number((n || 0).toFixed(3)).toLocaleString('en-PH');

const parse = (s) => new Date(String(s).replace(' ', 'T'));
export const fmtDateTime = (s) => (s ? parse(s).toLocaleString('en-PH', { dateStyle: 'medium', timeStyle: 'short' }) : '');
export const fmtTime = (s) => (s ? parse(s).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' }) : '');
export const fmtDay = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

export const ORDER_TYPES = { dine_in: 'Dine-in', takeout: 'Takeout', delivery: 'Delivery' };
export const METHODS = { cash: 'Cash', gcash: 'GCash', card: 'Card', other: 'Other' };
export const STATUS_LABEL = { open: 'Open', preparing: 'Preparing', served: 'Served', paid: 'Paid', void: 'Void' };

export const localToday = () => {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
