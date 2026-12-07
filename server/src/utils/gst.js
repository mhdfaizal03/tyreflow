/**
 * Round to 2 decimal places accurately.
 * @param {number} n
 * @returns {number}
 */
export function round2(n) {
  return Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
}

/**
 * Determine whether transaction is intra-state (CGST+SGST) or inter-state (IGST).
 * Defaults to CGST_SGST when partyState is omitted or matches businessState.
 * @param {string} businessState
 * @param {string} [partyState]
 * @returns {'CGST_SGST' | 'IGST'}
 */
export function resolveTaxType(businessState, partyState) {
  const b = (businessState || '').trim().toLowerCase();
  const p = (partyState || '').trim().toLowerCase();
  if (!b || !p || b === p) return 'CGST_SGST';
  return 'IGST';
}

/**
 * Calculate line-level and invoice-level GST totals.
 *
 * For INCLUSIVE pricing:
 *   gross = qty * unitPrice
 *   netAfterDiscount = max(0, gross - discount)
 *   taxable = netAfterDiscount / (1 + gstRate / 100)
 *   gstAmount = netAfterDiscount - taxable
 *   lineTotal = netAfterDiscount
 *
 * For EXCLUSIVE pricing:
 *   gross = qty * unitPrice
 *   taxable = max(0, gross - discount)
 *   gstAmount = taxable * (gstRate / 100)
 *   lineTotal = taxable + gstAmount
 *
 * @param {Object} params
 * @param {Array} params.items
 * @param {'INCLUSIVE' | 'EXCLUSIVE'} params.taxMode
 * @param {'CGST_SGST' | 'IGST'} params.taxType
 * @param {number} [params.freightCost=0]
 * @returns {Object}
 */
export function calculateDocumentTotals({
  items = [],
  taxMode = 'INCLUSIVE',
  taxType = 'CGST_SGST',
  freightCost = 0,
}) {
  let subtotal = 0;
  let totalDiscount = 0;
  let taxableTotal = 0;
  let cgstTotal = 0;
  let sgstTotal = 0;
  let igstTotal = 0;
  let lineGrandSum = 0;

  const computedItems = items.map((item) => {
    const qty = Number(item.qty || 0);
    const unitPrice = Number(item.unitPrice ?? item.purchasePrice ?? 0);
    const discount = Math.max(0, Number(item.discount || 0));
    const gstRate = Math.max(0, Number(item.gstRate ?? 28));

    const gross = round2(qty * unitPrice);
    const appliedDiscount = Math.min(gross, round2(discount));
    const netBase = round2(Math.max(0, gross - appliedDiscount));

    let taxableAmount = 0;
    let gstAmount = 0;
    let lineTotal = 0;

    if (taxMode === 'INCLUSIVE') {
      taxableAmount = round2(netBase / (1 + gstRate / 100));
      gstAmount = round2(netBase - taxableAmount);
      lineTotal = netBase;
    } else {
      taxableAmount = netBase;
      gstAmount = round2((taxableAmount * gstRate) / 100);
      lineTotal = round2(taxableAmount + gstAmount);
    }

    let cgst = 0;
    let sgst = 0;
    let igst = 0;
    if (taxType === 'IGST') {
      igst = gstAmount;
    } else {
      cgst = round2(gstAmount / 2);
      sgst = round2(gstAmount - cgst);
    }

    subtotal = round2(subtotal + gross);
    totalDiscount = round2(totalDiscount + appliedDiscount);
    taxableTotal = round2(taxableTotal + taxableAmount);
    cgstTotal = round2(cgstTotal + cgst);
    sgstTotal = round2(sgstTotal + sgst);
    igstTotal = round2(igstTotal + igst);
    lineGrandSum = round2(lineGrandSum + lineTotal);

    return {
      ...item,
      qty,
      unitPrice: round2(unitPrice),
      discount: appliedDiscount,
      gstRate,
      taxableAmount,
      cgst,
      sgst,
      igst,
      gstAmount,
      lineTotal,
    };
  });

  const freight = round2(Math.max(0, Number(freightCost || 0)));
  const rawTotal = round2(lineGrandSum + freight);
  const roundedGrand = round2(rawTotal);
  const roundOff = round2(roundedGrand - rawTotal);

  return {
    items: computedItems,
    subtotal,
    totalDiscount,
    taxableTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    gstTotal: round2(cgstTotal + sgstTotal + igstTotal),
    freightCost: freight,
    roundOff,
    grandTotal: roundedGrand,
  };
}
