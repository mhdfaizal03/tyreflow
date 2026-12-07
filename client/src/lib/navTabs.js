export function getInventoryTabs(can) {
  return [
    { label: 'Current Stock', to: '/stocks', end: true },
    { label: 'Tyre Catalogue', to: '/products', end: true },
    { label: 'Low Stock Alerts', to: '/products/low-stock' },
    ...(can('editStock') ? [{ label: 'Adjust Stock', to: '/stocks/adjustments' }] : []),
    { label: 'Stock Log', to: '/stocks/history' },
  ];
}

export function getCustomerTabs() {
  return [
    { label: 'All Customers', to: '/customers', end: true },
    { label: 'Customer Dues', to: '/customers/summary' },
  ];
}
