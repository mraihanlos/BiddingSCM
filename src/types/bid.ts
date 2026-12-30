export type WorkflowStage = 1 | 2;

export type AppView = 'workspace' | 'vendors';

export type AwardMode = 'overall' | 'split';

export type AiProvider = 'gemini' | 'ollama';

export type SignatureMode = 'full-8' | 'compact-3' | 'hidden';

export interface VendorDirectoryEntry {
  id: string;
  vendorName: string;
  pic: string;
  vendorMail: string;
  updatedAt: string;
}

export interface VendorQuoteCell {
  /** Raw text value: numeric string (e.g. "125000"), "NQ", or "" */
  unitPrice: string;
  /** Snapshot of the initial bid unit price before negotiation */
  initialUnitPrice?: string;
}

export interface LineItem {
  id: string;
  /** Sub-items do not increment the visible No. column (matching official form) */
  isSubItem: boolean;
  description: string;
  qtyOrder: number;
  unit: string;
  oeUnitPrice: number;
  /** Map of vendorId -> quote cell */
  quotes: Record<string, VendorQuoteCell>;
  /** For split-award mode: which vendorId is awarded this specific item */
  awardedVendorId?: string;
}

export interface VendorCommercialTerms {
  note: string;
  deliveryDate: string;
  termOfPayment: string;
  discount: string;
  warranty: string;
  validityOffers: string;
  transportationCosts: string;
}

export interface NegotiationRound {
  id: string;
  roundLabel: string; // e.g., "Initial Bid", "Round 1", "Final Negotiated"
  timestamp: string;
  quotedNet: number | null;
  notes: string;
  /** Snapshot of unit prices by itemId */
  itemUnitPrices: Record<string, string>;
}

export type FixedDiscountCondition = 'always' | 'full_award_only' | 'min_subtotal' | 'prorated';

export interface FixedDiscountRule {
  condition: FixedDiscountCondition;
  /** Minimum awarded subtotal in IDR required when condition === 'min_subtotal' */
  minSubtotalIdr?: number;
}

export type TermParseStatus = 'none' | 'free' | 'parsed' | 'unclear';
export type DiscountParseKind = 'none' | 'percent' | 'fixed' | 'unclear';

export interface Vendor {
  id: string;
  name: string;
  email: string;
  contactPerson: string;
  terms: VendorCommercialTerms;
  /** Configurable condition governing when a fixed IDR discount applies */
  fixedDiscountRule?: FixedDiscountRule;
  negotiationHistory: NegotiationRound[];
}

export interface ApprovalSlot {
  id: string;
  conditionLabel: string;
  roleTitle: string;
  name: string;
  dateLabel: string;
}

export interface BidCase {
  id: string;
  createdAt: string;
  updatedAt: string;
  subject: string;
  prNumber: string;
  openingDate: string;
  bidClosingDate: string;
  forexUsd: number;
  forexEur: number;
  fob: string;
  taxRatePercent: number;
  items: LineItem[];
  vendors: Vendor[];
  awardMode: AwardMode;
  selectedWinnerId: string;
  justifications: string[];
  approvals: ApprovalSlot[];
}

export interface DocumentControlSettings {
  companyName: string;
  companySubtitle: string;
  formCode: string;
  effectiveDate: string;
}

export interface AppSettings {
  aiProvider: AiProvider;
  geminiModel: string;
  ollamaEndpoint: string;
  ollamaModel: string;
  defaultTaxRate: number;
  signatureMode: SignatureMode;
  documentControl: DocumentControlSettings;
}

export interface VendorComputedTotals {
  vendorId: string;
  vendorName: string;
  subtotalItems: number;
  initialSubtotalItems: number;
  discountAmount: number;
  transportAmount: number;
  net: number;
  ppn: number;
  total: number;
  initialTotal: number;
  nqCount: number;
  missingCount: number;
  invalidPriceCount: number;
  isComplete: boolean;
  discountParseStatus: TermParseStatus;
  discountKind: DiscountParseKind;
  fixedDiscountRawAmount: number | null;
  fixedDiscountApplied: boolean;
  transportParseStatus: TermParseStatus;
  hasUnclearTerms: boolean;
  /** Percentage savings vs OE subtotal (positive means cheaper than OE) */
  savingsVsOePct: number | null;
  /** Percentage savings vs initial bid (positive means cheaper after negotiation) */
  savingsVsInitialPct: number | null;
}

export interface AwardBreakdownEntry {
  vendorId: string;
  vendorName: string;
  itemIds: string[];
  subtotal: number;
  discountAmount: number;
  transportAmount: number;
  fixedDiscountApplied: boolean;
  net: number;
  ppn: number;
  total: number;
}

export interface EvaluationSummary {
  oeGrandTotalRp: number;
  oeGrandTotalUsd: number | null;
  oeGrandTotalEur: number | null;
  oeGrandTotalInclPpn: number;
  /** Sum of OE strictly for line items that have been awarded */
  awardedOeNetRp: number;
  awardedItemIds: string[];
  unawardedItemIds: string[];
  vendorTotals: Record<string, VendorComputedTotals>;
  lowestCompleteVendorId: string | null;
  lowestOverallVendorId: string | null;
  /** Map of itemId -> lowest valid numeric unit price across all vendors */
  lowestUnitPriceByItem: Record<string, number | null>;
  incompleteVendorIds: string[];
  unclearTermsVendorIds: string[];
  awardEntries: AwardBreakdownEntry[];
  awardedGrandTotalInclPpn: number;
  awardedNetTotal: number;
  exceedsOeBudget: boolean;
  oeVarianceRp: number;
  oeVariancePct: number | null;
}
