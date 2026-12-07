import { Link } from 'react-router-dom';
import { Icon, Modal } from './UI.jsx';

export function WorkflowGuideModal({ open, onClose }) {
  const steps = [
    {
      step: '1',
      title: 'Add Tyres & Opening Stock',
      desc: 'Add your tyre brands, sizes (like 195/65 R15), GST %, selling price, and starting stock quantities.',
      to: '/products',
      cta: 'Tyre Catalogue',
      flow: 'Creates the tyre listing and opening stock count',
    },
    {
      step: '2',
      title: 'Enter Supplier Purchase Bills',
      desc: 'Record incoming stock from suppliers. Quantities increase automatically and your average buy cost updates.',
      to: '/purchases/new',
      cta: 'New Purchase',
      flow: 'Adds stock count, updates buy cost, and tracks supplier dues',
    },
    {
      step: '3',
      title: 'Make Customer Bills & Print',
      desc: 'Pick tyres or scan barcodes, choose Cash, UPI, Credit, or Split payment, and print 58mm, 80mm, or A4 bills.',
      to: '/sales/new',
      cta: 'New Bill (POS)',
      flow: 'Reduces stock automatically and logs payment to Cash or Bank',
    },
    {
      step: '4',
      title: 'Collect Dues & Log Expenses',
      desc: 'Record payments received from credit customers and track daily shop expenses like rent, power, or wages.',
      to: '/customers/summary',
      cta: 'Customer Dues',
      flow: 'Clears customer balances and keeps Cash/Bank totals accurate',
    },
    {
      step: '5',
      title: 'Check Daily Summary & Reports',
      desc: 'Review daily sales, low stock alerts, customer dues, and business profit in one place.',
      to: '/reports',
      cta: 'Open Reports',
      flow: 'Live snapshot of sales, stock, dues, and cash/bank',
    },
  ];

  return (
    <Modal open={open} title="Quick Start Guide — How TyreFlow Works" onClose={onClose} maxWidth="max-w-3xl">
      <div className="flex flex-col gap-3">
        <p className="text-body-sm text-on-surface-muted">
          Everything in TyreFlow stays connected automatically. Follow these 5 everyday steps to run your tyre shop smoothly:
        </p>

        <div className="flex flex-col gap-2.5">
          {steps.map((s) => (
            <div
              key={s.step}
              className="border border-border rounded-md p-3 bg-surface-subtle flex flex-wrap items-start justify-between gap-3"
            >
              <div className="flex items-start gap-3 flex-1 min-w-60">
                <span className="w-7 h-7 rounded-full bg-primary text-on-primary font-label text-label-sm flex items-center justify-center shrink-0">
                  {s.step}
                </span>
                <div>
                  <h3 className="font-title text-title-md text-on-surface">{s.title}</h3>
                  <p className="text-body-sm text-on-surface-muted mt-0.5">{s.desc}</p>
                  <p className="mt-1 text-body-sm text-on-lavender-tint bg-lavender-tint/70 px-2.5 py-0.5 rounded inline-block">
                    {s.flow}
                  </p>
                </div>
              </div>
              <Link
                to={s.to}
                onClick={onClose}
                className="inline-flex items-center gap-1 px-3 py-1.5 bg-surface hover:bg-lavender-tint border border-border rounded font-label text-label-sm shrink-0"
              >
                {s.cta}
                <Icon name="arrow_forward" className="text-body-sm" />
              </Link>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
