import mongoose from 'mongoose';

export const MAX_ORGANIZATIONS = 5;

const organizationSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    domain: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 160 },
    active: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null }
  },
  {
    collection: 'Organizations',
    timestamps: true
  }
);

organizationSchema.index({ domain: 1, active: 1 });

export function normalizeDomain(raw = '') {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '');
}

export function extractEmailDomain(email = '') {
  const parts = String(email || '').trim().toLowerCase().split('@');
  return parts.length === 2 ? parts[1] : '';
}

const Organization = mongoose.model('Organization', organizationSchema);

/**
 * Seeds approved organization domains from ALLOWED_DOMAINS (comma-separated) or ALLOWED_DOMAIN
 * on first access if the Organizations collection is empty. Enforces the 5-organization cap.
 */
export async function ensureSeededOrganizations() {
  const count = await Organization.countDocuments();
  if (count > 0) return;

  const raw = process.env.ALLOWED_DOMAINS || process.env.ALLOWED_DOMAIN || '';
  const domains = [...new Set(raw.split(',').map(normalizeDomain).filter(Boolean))].slice(0, MAX_ORGANIZATIONS);
  if (!domains.length) return;

  const docs = domains.map((domain) => {
    const label = domain.split('.')[0] || domain;
    return {
      name: label.charAt(0).toUpperCase() + label.slice(1),
      domain,
      active: true
    };
  });

  try {
    await Organization.insertMany(docs, { ordered: false });
  } catch (err) {
    if (err?.code !== 11000) console.error('Org seed error:', err.message);
  }
}

export async function findActiveOrganizationByEmail(email) {
  await ensureSeededOrganizations();
  const domain = extractEmailDomain(email);
  if (!domain) return null;
  return Organization.findOne({ domain, active: true }).lean();
}

export default Organization;
