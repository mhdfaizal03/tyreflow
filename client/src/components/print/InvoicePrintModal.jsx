import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatDate, formatINR } from '../../lib/format.js';
import { optimizeImageUrl } from '../../lib/imageUpload.js';
import { Icon } from '../common/UI.jsx';

function PrintableDocument({ doc, docType = 'sale', format, profile }) {
  if (!doc) return null;

  const isPurchase = docType === 'purchase';
  const isThermal = (format || '').includes('Thermal');
  const is58mm = format === '58mm Compact Thermal';
  const docNo = isPurchase ? doc.purchaseNo : doc.invoiceNo;
  const partyName = isPurchase ? doc.supplierName : doc.customerName;
  const partyMobile = isPurchase ? '' : doc.customerMobile;
  const partyState = isPurchase ? doc.supplierState : doc.customerState;
  const items = doc.items || [];

  if (isThermal) {
    return (
      <div
        className={`bg-white text-black mx-auto p-3 font-body ${
          is58mm ? 'w-[58mm] text-[10px]' : 'w-[80mm] text-[11px]'
        }`}
      >
        <div className="text-center border-b border-dashed border-gray-500 pb-2 mb-2">
          {profile?.logoUrl && (
            <img
              src={optimizeImageUrl(profile.logoUrl, { width: 200 })}
              alt={profile?.shopName || 'Logo'}
              className="h-10 mx-auto mb-1 object-contain"
            />
          )}
          <div className="font-headline font-bold text-sm">{profile?.shopName || 'TyreFlow'}</div>
          {profile?.address && <div>{profile.address}</div>}
          {(profile?.city || profile?.state) && (
            <div>{[profile.city, profile.state, profile.pincode].filter(Boolean).join(', ')}</div>
          )}
          {profile?.phone && <div>Ph: {profile.phone}</div>}
          {profile?.gstin && <div className="font-mono">GSTIN: {profile.gstin}</div>}
          <div className="mt-1 font-bold uppercase tracking-wider">
            {isPurchase ? 'Purchase Receipt' : 'Tax Invoice'}
          </div>
        </div>

        <div className="flex justify-between gap-2 border-b border-dashed border-gray-500 pb-1.5 mb-2">
          <div>
            <div>
              <strong>No:</strong> <span className="font-mono">{docNo}</span>
            </div>
            <div>
              <strong>Date:</strong> {formatDate(doc.date)}
            </div>
          </div>
          <div className="text-right">
            <div>
              <strong>{partyName}</strong>
            </div>
            {partyMobile && <div>{partyMobile}</div>}
            {doc.vehicleRegNo && <div className="font-mono">{doc.vehicleRegNo}</div>}
          </div>
        </div>

        <table className="w-full text-left border-collapse mb-2">
          <thead>
            <tr className="border-b border-gray-500">
              <th className="py-1">Item</th>
              <th className="py-1 text-right">Qty</th>
              <th className="py-1 text-right">Rate</th>
              <th className="py-1 text-right">Amt</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-300">
            {items.map((it, idx) => (
              <tr key={idx}>
                <td className="py-1 pr-1">
                  <div className="font-semibold">{it.name}</div>
                  <div className="text-[10px] text-gray-700 font-mono">
                    {[
                      it.tyreSize,
                      profile?.showHsnOnThermal !== false && it.hsnCode ? `HSN ${it.hsnCode}` : '',
                      `${it.gstRate}%`,
                    ]
                      .filter(Boolean)
                      .join(' • ')}
                  </div>
                </td>
                <td className="py-1 text-right tabular-nums">{it.qty}</td>
                <td className="py-1 text-right tabular-nums">
                  {Number(it.unitPrice ?? it.purchasePrice ?? 0).toFixed(0)}
                </td>
                <td className="py-1 text-right tabular-nums font-semibold">
                  {Number(it.lineTotal || 0).toFixed(2)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="border-t border-dashed border-gray-500 pt-1.5 flex flex-col gap-0.5">
          <div className="flex justify-between">
            <span>Taxable Value</span>
            <span className="tabular-nums">{formatINR(doc.taxableTotal, 2)}</span>
          </div>
          {doc.taxType === 'IGST' ? (
            <div className="flex justify-between">
              <span>IGST</span>
              <span className="tabular-nums">{formatINR(doc.igstTotal, 2)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between">
                <span>CGST</span>
                <span className="tabular-nums">{formatINR(doc.cgstTotal, 2)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST</span>
                <span className="tabular-nums">{formatINR(doc.sgstTotal, 2)}</span>
              </div>
            </>
          )}
          {doc.totalDiscount > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span className="tabular-nums">- {formatINR(doc.totalDiscount, 2)}</span>
            </div>
          )}
          {doc.totalDiscount > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span className="tabular-nums">- {formatINR(doc.totalDiscount, 2)}</span>
            </div>
          )}
          {doc.freightCost > 0 && (
            <div className="flex justify-between">
              <span>Freight</span>
              <span className="tabular-nums">{formatINR(doc.freightCost, 2)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-sm border-t border-gray-500 pt-1 mt-0.5">
            <span>Grand Total</span>
            <span className="tabular-nums">{formatINR(doc.grandTotal, 2)}</span>
          </div>
          <div className="flex justify-between">
            <span>Paid ({doc.paymentMethod})</span>
            <span className="tabular-nums">{formatINR(doc.paidAmount, 2)}</span>
          </div>
          {doc.balanceDue > 0 && (
            <div className="flex justify-between font-bold">
              <span>Balance Due</span>
              <span className="tabular-nums">{formatINR(doc.balanceDue, 2)}</span>
            </div>
          )}
        </div>

        {profile?.upiId && !isPurchase && (
          <div className="mt-2 text-center font-mono text-[10px]">UPI: {profile.upiId}</div>
        )}
        {profile?.termsAndNotes && (
          <div className="mt-2 pt-1.5 border-t border-dashed border-gray-400 text-[9px] text-center text-gray-700">
            {profile.termsAndNotes}
          </div>
        )}
        <div className="mt-2 text-center font-semibold">Thank you for your business!</div>
      </div>
    );
  }

  // Full A4 GST Tax Invoice / Purchase Bill Layout
  return (
    <div className="bg-white text-black w-full max-w-[210mm] mx-auto p-6 border border-gray-300 text-xs">
      <div className="flex justify-between items-start border-b-2 border-gray-800 pb-4 mb-4">
        <div className="flex items-start gap-3">
          {profile?.logoUrl && (
            <img
              src={optimizeImageUrl(profile.logoUrl, { width: 200 })}
              alt={profile?.shopName || 'Logo'}
              className="w-14 h-14 object-contain rounded shrink-0"
            />
          )}
          <div>
            <h2 className="font-headline text-xl font-bold uppercase tracking-tight">
              {profile?.legalName || profile?.shopName || 'TyreFlow'}
            </h2>
            {profile?.address && <p className="text-gray-700">{profile.address}</p>}
            {(profile?.city || profile?.state) && (
              <p className="text-gray-700">
                {[profile.city, profile.state, profile.pincode].filter(Boolean).join(', ')}
              </p>
            )}
            <p className="mt-1">
              {profile?.phone && <span>Ph: {profile.phone}</span>}
              {profile?.email && <span className="ml-3">Email: {profile.email}</span>}
            </p>
            {profile?.gstin && <p className="font-mono font-semibold mt-0.5">GSTIN: {profile.gstin}</p>}
          </div>
        </div>

        <div className="text-right">
          <div className="inline-block px-3 py-1 bg-gray-900 text-white font-bold uppercase tracking-wider text-xs mb-2">
            {isPurchase ? 'Purchase Voucher' : 'Tax Invoice'}
          </div>
          <p>
            <strong>{isPurchase ? 'PO No:' : 'Invoice No:'}</strong>{' '}
            <span className="font-mono">{docNo}</span>
          </p>
          <p>
            <strong>Date:</strong> {formatDate(doc.date)}
          </p>
          {doc.supplierInvoiceNo && (
            <p>
              <strong>Supplier Bill:</strong> <span className="font-mono">{doc.supplierInvoiceNo}</span>
            </p>
          )}
          <p>
            <strong>Status:</strong> {doc.status}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 bg-gray-50 border border-gray-300 rounded p-3 mb-4">
        <div>
          <div className="text-[10px] uppercase font-bold text-gray-500">
            {isPurchase ? 'Supplier Details' : 'Billed To'}
          </div>
          <div className="font-bold text-sm">{partyName}</div>
          {partyMobile && <div>Mobile: {partyMobile}</div>}
          {partyState && <div>State: {partyState}</div>}
          {(doc.customerGstin || doc.customer?.gstin) && (
            <div className="font-mono">GSTIN: {doc.customerGstin || doc.customer?.gstin}</div>
          )}
        </div>
        <div className="text-right">
          <div className="text-[10px] uppercase font-bold text-gray-500">Vehicle &amp; Payment</div>
          {doc.vehicleRegNo && (
            <div>
              Vehicle No: <strong className="font-mono">{doc.vehicleRegNo}</strong>
            </div>
          )}
          <div>
            Payment Mode: <strong>{doc.paymentMethod}</strong>
          </div>
          <div>
            Tax Mode: <strong>{doc.taxMode}</strong> ({doc.taxType === 'IGST' ? 'IGST' : 'CGST + SGST'})
          </div>
        </div>
      </div>

      <table className="w-full text-left border-collapse border border-gray-300 mb-4">
        <thead>
          <tr className="bg-gray-900 text-white">
            <th className="p-2 border border-gray-700">#</th>
            <th className="p-2 border border-gray-700">Product &amp; Tyre Size</th>
            <th className="p-2 border border-gray-700">HSN</th>
            <th className="p-2 border border-gray-700 text-right">Qty</th>
            <th className="p-2 border border-gray-700 text-right">Rate (₹)</th>
            <th className="p-2 border border-gray-700 text-right">Disc (₹)</th>
            <th className="p-2 border border-gray-700 text-right">Taxable (₹)</th>
            <th className="p-2 border border-gray-700 text-right">GST</th>
            <th className="p-2 border border-gray-700 text-right">Total (₹)</th>
          </tr>
        </thead>
        <tbody>
          {items.map((it, idx) => (
            <tr key={idx} className="border-b border-gray-300">
              <td className="p-2 border-r border-gray-300">{idx + 1}</td>
              <td className="p-2 border-r border-gray-300">
                <div className="font-semibold">{it.name}</div>
                <div className="text-[11px] text-gray-600 font-mono">
                  {[it.brand, it.tyreSize].filter(Boolean).join(' • ')}
                </div>
              </td>
              <td className="p-2 border-r border-gray-300 font-mono">{it.hsnCode || '4011'}</td>
              <td className="p-2 border-r border-gray-300 text-right tabular-nums">{it.qty}</td>
              <td className="p-2 border-r border-gray-300 text-right tabular-nums">
                {Number(it.unitPrice ?? it.purchasePrice ?? 0).toFixed(2)}
              </td>
              <td className="p-2 border-r border-gray-300 text-right tabular-nums">
                {Number(it.discount || 0).toFixed(2)}
              </td>
              <td className="p-2 border-r border-gray-300 text-right tabular-nums">
                {Number(it.taxableAmount || 0).toFixed(2)}
              </td>
              <td className="p-2 border-r border-gray-300 text-right tabular-nums">
                {Number(it.gstAmount || 0).toFixed(2)} ({it.gstRate}%)
              </td>
              <td className="p-2 text-right tabular-nums font-semibold">
                {Number(it.lineTotal || 0).toFixed(2)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="grid grid-cols-2 gap-6 items-start">
        <div className="border border-gray-300 rounded p-3 flex flex-col gap-1">
          {profile?.bankAccountName && (
            <div>
              <strong>Bank:</strong> {profile.bankAccountName}
              {profile.bankAccountNumber ? ` • A/c: ${profile.bankAccountNumber}` : ''}
              {profile.bankIfsc ? ` • IFSC: ${profile.bankIfsc}` : ''}
            </div>
          )}
          {profile?.upiId && (
            <div>
              <strong>UPI ID:</strong> <span className="font-mono">{profile.upiId}</span>
            </div>
          )}
          {doc.notes && (
            <div>
              <strong>Notes:</strong> {doc.notes}
            </div>
          )}
          {profile?.termsAndNotes && (
            <div className="text-[11px] text-gray-600 mt-1">{profile.termsAndNotes}</div>
          )}
        </div>

        <div className="border border-gray-300 rounded p-3 flex flex-col gap-1">
          <div className="flex justify-between">
            <span>Taxable Amount</span>
            <span className="tabular-nums">{formatINR(doc.taxableTotal, 2)}</span>
          </div>
          {doc.taxType === 'IGST' ? (
            <div className="flex justify-between">
              <span>IGST</span>
              <span className="tabular-nums">{formatINR(doc.igstTotal, 2)}</span>
            </div>
          ) : (
            <>
              <div className="flex justify-between">
                <span>CGST</span>
                <span className="tabular-nums">{formatINR(doc.cgstTotal, 2)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST</span>
                <span className="tabular-nums">{formatINR(doc.sgstTotal, 2)}</span>
              </div>
            </>
          )}
          {doc.totalDiscount > 0 && (
            <div className="flex justify-between">
              <span>Discount</span>
              <span className="tabular-nums">- {formatINR(doc.totalDiscount, 2)}</span>
            </div>
          )}
          {doc.freightCost > 0 && (
            <div className="flex justify-between">
              <span>Freight</span>
              <span className="tabular-nums">{formatINR(doc.freightCost, 2)}</span>
            </div>
          )}
          <div className="flex justify-between font-bold text-sm border-t border-gray-400 pt-1 mt-1">
            <span>Grand Total</span>
            <span className="tabular-nums">{formatINR(doc.grandTotal, 2)}</span>
          </div>
          <div className="flex justify-between">
            <span>Paid Amount</span>
            <span className="tabular-nums">{formatINR(doc.paidAmount, 2)}</span>
          </div>
          {doc.balanceDue > 0 && (
            <div className="flex justify-between font-bold text-red-700">
              <span>Balance Due</span>
              <span className="tabular-nums">{formatINR(doc.balanceDue, 2)}</span>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8 pt-4 flex justify-between items-end text-[11px] text-gray-600">
        <div>Customer Signature</div>
        <div className="text-right">
          <div className="font-semibold text-black">For {profile?.shopName || 'TyreFlow'}</div>
          <div className="mt-6">Authorized Signatory</div>
        </div>
      </div>
    </div>
  );
}

export function InvoicePrintModal({ sale, purchase, profile, onClose }) {
  const doc = sale || purchase;
  const docType = purchase ? 'purchase' : 'sale';
  const resolvedDefaultFormat =
    doc?.printFormat || (purchase ? 'A4 GST Tax Invoice' : profile?.defaultPrintFormat || '80mm Thermal Receipt');
  const [format, setFormat] = useState(resolvedDefaultFormat);

  useEffect(() => {
    if (doc) {
      setFormat(resolvedDefaultFormat);
    }
  }, [doc?._id, resolvedDefaultFormat]);

  useEffect(() => {
    if (!doc) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('printing-doc');
    };
  }, [doc, onClose]);

  if (!doc) return null;

  const docNo = purchase ? doc.purchaseNo : doc.invoiceNo;
  const printPortalEl = document.getElementById('print-portal');

  const handlePrint = () => {
    document.body.classList.add('printing-doc');
    const cleanup = () => {
      document.body.classList.remove('printing-doc');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
  };

  return (
    <>
      <div
        onMouseDown={(e) => {
          if (e.target === e.currentTarget) onClose?.();
        }}
        className="no-print fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-2 sm:p-4 overflow-y-auto"
      >
        <div className="bg-surface border border-border rounded-xl sm:rounded-lg w-full max-w-4xl flex flex-col max-h-[92vh]">
          <div className="px-3.5 py-2.5 sm:px-5 sm:py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Icon name="receipt_long" className="text-primary shrink-0" />
              <h2 className="font-title text-title-md text-on-surface truncate">
                Print Preview — {docNo}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
              <select
                value={format}
                onChange={(e) => setFormat(e.target.value)}
                className="flex-1 sm:flex-initial min-w-0 px-2.5 py-1.5 bg-surface border border-border rounded text-body-sm"
              >
                <option>80mm Thermal Receipt</option>
                <option>58mm Compact Thermal</option>
                <option>A4 GST Tax Invoice</option>
              </select>
              <button
                type="button"
                onClick={handlePrint}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-sm cursor-pointer"
              >
                <Icon name="print" className="text-body-md" />
                Print Now
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 border border-border rounded font-label text-label-sm cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>

          <div className="p-3 sm:p-6 overflow-y-auto bg-main-bg flex justify-center">
            <PrintableDocument doc={doc} docType={docType} format={format} profile={profile} />
          </div>
        </div>
      </div>

      {printPortalEl &&
        createPortal(
          <PrintableDocument doc={doc} docType={docType} format={format} profile={profile} />,
          printPortalEl
        )}
    </>
  );
}
