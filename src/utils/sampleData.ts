import type {
  ApprovalSlot,
  AppSettings,
  BidCase,
  Vendor,
  VendorDirectoryEntry,
} from '../types/bid';

export const DEFAULT_VENDOR_DIRECTORY: VendorDirectoryEntry[] = [
  {
    id: 'dir-v-1',
    vendorName: 'PT Mitra Medika Nusantara',
    pic: 'Budi Santoso',
    vendorMail: 'sales@mitramedika.co.id',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'dir-v-2',
    vendorName: 'PT Sentosa Safety Supply',
    pic: 'Dewi Anggraini',
    vendorMail: 'procurement@sentosasafety.co.id',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
  {
    id: 'dir-v-3',
    vendorName: 'PT Laboratorium Solusi Indonesia',
    pic: 'Hendra Wijaya',
    vendorMail: 'quotation@labsolusi.co.id',
    updatedAt: '2026-10-01T08:00:00.000Z',
  },
];

export const DEFAULT_APPROVAL_SLOTS: ApprovalSlot[] = [
  {
    id: 'ap-1',
    conditionLabel: 'Prepared by',
    roleTitle: 'Buyer',
    name: '(Nama)',
    dateLabel: '08/10/2026',
  },
  {
    id: 'ap-2',
    conditionLabel: 'Reviewed By',
    roleTitle: 'Group SCM Manager',
    name: '(Nama)',
    dateLabel: '08/10/2026',
  },
  {
    id: 'ap-3',
    conditionLabel: 'Approved by if > 300 millions',
    roleTitle: 'Group SCM Deputy General Manager',
    name: '(Nama)',
    dateLabel: '08/10/2026',
  },
  {
    id: 'ap-4',
    conditionLabel: 'Approved by',
    roleTitle: 'Chief Supply Chain Management Officer',
    name: '(Nama)',
    dateLabel: '08/10/2026',
  },
  {
    id: 'ap-5',
    conditionLabel: 'if >= 100millions, approved by',
    roleTitle: 'Deputy GM Finance & Accounting',
    name: '(Nama)',
    dateLabel: 'Sign & date',
  },
  {
    id: 'ap-6',
    conditionLabel: 'if >= Rp 1 billions, Approved by',
    roleTitle: 'Chief Financial Officer',
    name: '(Nama)',
    dateLabel: 'Sign & date',
  },
  {
    id: 'ap-7',
    conditionLabel: 'if >= Rp 5 billions, Approved by',
    roleTitle: 'CFO MHAL',
    name: '(Nama)',
    dateLabel: 'Sign & date',
  },
  {
    id: 'ap-8',
    conditionLabel: 'if >= Rp 20 billions, Approved by',
    roleTitle: 'Managing Director MHAL',
    name: '(Nama)',
    dateLabel: 'Sign & date',
  },
];

export const DEFAULT_SETTINGS: AppSettings = {
  aiProvider: 'gemini',
  geminiModel: 'gemini-4-hydrogen',
  ollamaEndpoint: 'http://localhost:11434',
  ollamaModel: 'llama3.1',
  defaultTaxRate: 11,
  signatureMode: 'full-8',
  documentControl: {
    companyName: 'MOYA',
    companySubtitle: 'Moya Indonesia Holdings Pte. Ltd.',
    formCode: 'MIH/SCMA/FM-001 Rev.01',
    effectiveDate: 'Tgl Berlaku: 7 Juli 2025',
  },
};

export function createVendor(id: string, name: string): Vendor {
  return {
    id,
    name,
    email: '',
    contactPerson: '',
    terms: {
      note: '',
      deliveryDate: 'max 2 weeks after PO',
      termOfPayment: '30 working days after receive goods and invoice',
      discount: '',
      warranty: '',
      validityOffers: '30 days',
      transportationCosts: 'Included',
    },
    negotiationHistory: [],
  };
}

/**
 * Realistic 4-item (+ 1 sub-item) procurement case matching the official APD Lab PDF
 * with 3 vendors, NQ values, negotiation rounds, and PPN 11%.
 */
export function createSampleBidCase(): BidCase {
  const now = new Date().toISOString();
  return {
    id: 'case-sample-apd-lab',
    createdAt: now,
    updatedAt: now,
    subject: 'APD Lab',
    prNumber: 'ASB/2026/11/K00/441',
    openingDate: 'December 7, 2026',
    bidClosingDate: 'October 1, 2026',
    forexUsd: 16200,
    forexEur: 17500,
    fob: 'Franco Lab Site',
    taxRatePercent: 11,
    vendors: [
      {
        id: 'v-1',
        name: 'PT Mitra Medika Nusantara',
        email: 'sales@mitramedika.co.id',
        contactPerson: 'Budi Santoso',
        terms: {
          note: 'Item 4 stok kosong (NQ)',
          deliveryDate: 'max 2 weeks after PO',
          termOfPayment: '30 working days after receive goods and invoice',
          discount: '',
          warranty: 'Replacement for defect',
          validityOffers: '14 days',
          transportationCosts: 'Included',
        },
        negotiationHistory: [
          {
            id: 'neg-v1-0',
            roundLabel: 'Initial Bid',
            timestamp: '2026-10-02 09:30',
            quotedNet: 615000,
            notes: 'Penawaran awal diterima; item 4 (3M 6002) tidak tersedia / NQ.',
            itemUnitPrices: {
              'item-1': '95000',
              'item-1b': '98000',
              'item-2': '112000',
              'item-3': '107500',
              'item-4': 'NQ',
            },
          },
        ],
      },
      {
        id: 'v-2',
        name: 'PT Sentosa Safety Supply',
        email: 'procurement@sentosasafety.co.id',
        contactPerson: 'Dewi Anggraini',
        terms: {
          note: 'Ready stock semua item',
          deliveryDate: 'max 2 weeks after PO',
          termOfPayment: '30 working days after receive goods and invoice',
          discount: '2%',
          warranty: '3 months factory defect',
          validityOffers: '30 days',
          transportationCosts: 'Included',
        },
        negotiationHistory: [
          {
            id: 'neg-v2-0',
            roundLabel: 'Initial Bid',
            timestamp: '2026-10-02 10:15',
            quotedNet: 1185000,
            notes: 'Penawaran awal lengkap semua item namun di atas OE.',
            itemUnitPrices: {
              'item-1': '98000',
              'item-1b': '102000',
              'item-2': '115000',
              'item-3': '115000',
              'item-4': '542000',
            },
          },
          {
            id: 'neg-v2-1',
            roundLabel: 'Round 1',
            timestamp: '2026-10-04 14:20',
            quotedNet: 1110000,
            notes: 'Menurunkan harga filter 3M dan memberi diskon tambahan 2%.',
            itemUnitPrices: {
              'item-1': '92000',
              'item-1b': '96000',
              'item-2': '108000',
              'item-3': '108000',
              'item-4': '506000',
            },
          },
        ],
      },
      {
        id: 'v-3',
        name: 'PT Laboratorium Solusi Indonesia',
        email: 'quotation@labsolusi.co.id',
        contactPerson: 'Hendra Wijaya',
        terms: {
          note: 'Original 3M & Sensi resmi distributor',
          deliveryDate: 'max 2 weeks after PO',
          termOfPayment: '30 working days after receive goods and invoice',
          discount: '',
          warranty: '6 months official distributor',
          validityOffers: '30 days',
          transportationCosts: 'Free delivery Jabodetabek',
        },
        negotiationHistory: [
          {
            id: 'neg-v3-0',
            roundLabel: 'Initial Bid',
            timestamp: '2026-10-02 11:05',
            quotedNet: 1095000,
            notes: 'Penawaran awal lengkap dan kompetitif.',
            itemUnitPrices: {
              'item-1': '90000',
              'item-1b': '92000',
              'item-2': '105000',
              'item-3': '105000',
              'item-4': '508000',
            },
          },
          {
            id: 'neg-v3-1',
            roundLabel: 'Final Negotiated',
            timestamp: '2026-10-05 16:00',
            quotedNet: 998000,
            notes: 'Sepakat turun 8.9% dari penawaran awal dan berada di bawah OE.',
            itemUnitPrices: {
              'item-1': '82000',
              'item-1b': '85000',
              'item-2': '98000',
              'item-3': '98000',
              'item-4': '455000',
            },
          },
        ],
      },
    ],
    items: [
      {
        id: 'item-1',
        isSubItem: false,
        description: 'Masker Disposable sensi. 2 box non hijab',
        qtyOrder: 2,
        unit: 'pcs',
        oeUnitPrice: 90000,
        quotes: {
          'v-1': { unitPrice: '92000', initialUnitPrice: '95000' },
          'v-2': { unitPrice: '92000', initialUnitPrice: '98000' },
          'v-3': { unitPrice: '82000', initialUnitPrice: '90000' },
        },
        awardedVendorId: 'v-3',
      },
      {
        id: 'item-1b',
        isSubItem: true,
        description: '1 box hijab',
        qtyOrder: 1,
        unit: 'Pcs',
        oeUnitPrice: 92000,
        quotes: {
          'v-1': { unitPrice: '95000', initialUnitPrice: '98000' },
          'v-2': { unitPrice: '96000', initialUnitPrice: '102000' },
          'v-3': { unitPrice: '85000', initialUnitPrice: '92000' },
        },
        awardedVendorId: 'v-3',
      },
      {
        id: 'item-2',
        isSubItem: false,
        description: 'Sarung Tangan Sensi ukuran small',
        qtyOrder: 1,
        unit: 'box',
        oeUnitPrice: 105000,
        quotes: {
          'v-1': { unitPrice: '108000', initialUnitPrice: '112000' },
          'v-2': { unitPrice: '108000', initialUnitPrice: '115000' },
          'v-3': { unitPrice: '98000', initialUnitPrice: '105000' },
        },
        awardedVendorId: 'v-3',
      },
      {
        id: 'item-3',
        isSubItem: false,
        description: 'Sarung tangan Sensi ukuran L',
        qtyOrder: 2,
        unit: 'box',
        oeUnitPrice: 105000,
        quotes: {
          'v-1': { unitPrice: '105000', initialUnitPrice: '107500' },
          'v-2': { unitPrice: '108000', initialUnitPrice: '115000' },
          'v-3': { unitPrice: '98000', initialUnitPrice: '105000' },
        },
        awardedVendorId: 'v-3',
      },
      {
        id: 'item-4',
        isSubItem: false,
        description: 'Dual Catridge Filter Masker 3 M 6002',
        qtyOrder: 1,
        unit: 'Pcs',
        oeUnitPrice: 480000,
        quotes: {
          'v-1': { unitPrice: 'NQ', initialUnitPrice: 'NQ' },
          'v-2': { unitPrice: '506000', initialUnitPrice: '542000' },
          'v-3': { unitPrice: '455000', initialUnitPrice: '508000' },
        },
        awardedVendorId: 'v-3',
      },
    ],
    awardMode: 'overall',
    selectedWinnerId: 'v-3',
    justifications: [
      'Quotation terdiri dari 3 rekanan',
      'Pemenang Pengadaan ialah PT Laboratorium Solusi Indonesia, sesuai dengan budget dan kebutuhan user',
      'Pengadaan sudah sesuai dengan permintaan user',
    ],
    approvals: DEFAULT_APPROVAL_SLOTS.map((slot) => ({ ...slot })),
  };
}

export function createBlankBidCase(defaultTaxRate = 11): BidCase {
  const now = new Date().toISOString();
  const idSuffix = Math.random().toString(36).slice(2, 8);
  const v1 = createVendor(`v-${idSuffix}-1`, 'PT A');
  const v2 = createVendor(`v-${idSuffix}-2`, 'PT B');
  const v3 = createVendor(`v-${idSuffix}-3`, 'PT C');
  return {
    id: `case-${Date.now()}-${idSuffix}`,
    createdAt: now,
    updatedAt: now,
    subject: '',
    prNumber: '',
    openingDate: new Date().toLocaleDateString('en-US', {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    }),
    bidClosingDate: '',
    forexUsd: 16200,
    forexEur: 17500,
    fob: '',
    taxRatePercent: defaultTaxRate,
    vendors: [v1, v2, v3],
    items: [
      {
        id: `item-${idSuffix}-1`,
        isSubItem: false,
        description: '',
        qtyOrder: 1,
        unit: 'pcs',
        oeUnitPrice: 0,
        quotes: {
          [v1.id]: { unitPrice: '' },
          [v2.id]: { unitPrice: '' },
          [v3.id]: { unitPrice: '' },
        },
      },
    ],
    awardMode: 'overall',
    selectedWinnerId: v3.id,
    justifications: [
      'Quotation terdiri dari 3 rekanan',
      'Pemenang Pengadaan ialah PT C, sesuai dengan budget dan kebutuhan user',
      'Pengadaan sudah sesuai dengan permintaan user',
    ],
    approvals: DEFAULT_APPROVAL_SLOTS.map((slot) => ({ ...slot })),
  };
}
