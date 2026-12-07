import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { User, FULL_OWNER_PERMISSIONS } from '../models/User.js';
import { BusinessProfile } from '../models/BusinessProfile.js';
import { AppError, asyncHandler } from '../middleware/errorHandler.js';
import { getJwtSecret } from '../middleware/auth.js';
import { runInTransaction } from '../utils/dbHelpers.js';
import { destroyCloudinaryImage } from '../utils/cloudinary.js';

function signToken(user) {
  return jwt.sign(
    { sub: user._id.toString(), role: user.role, company: user.company?.toString() },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
  );
}

function sanitizeUser(user) {
  return {
    _id: user._id,
    company: user.company,
    name: user.name,
    mobile: user.mobile,
    email: user.email,
    role: user.role,
    avatarUrl: user.avatarUrl || '',
    avatarPublicId: user.avatarPublicId || '',
    permissions: user.role === 'Owner' ? FULL_OWNER_PERMISSIONS : user.permissions,
    active: user.active,
  };
}

/**
 * GET /api/v1/auth/status
 * Indicates whether first-time Owner setup is required (0 users in DB).
 */
export const getAuthStatus = asyncHandler(async (_req, res) => {
  const userCount = await User.countDocuments();
  res.json({
    needsSetup: userCount === 0,
  });
});

const setupSchema = z.object({
  ownerName: z.string().min(2, 'Owner name is required'),
  mobile: z.string().min(8, 'Valid mobile number is required'),
  email: z.string().trim().email().optional().or(z.literal('')),
  password: z.string().min(4, 'Password must be at least 4 characters'),
  shopName: z.string().min(2, 'Shop name is required'),
  gstin: z.string().optional().default(''),
  state: z.string().min(2, 'State is required').default('Maharashtra'),
  city: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  address: z.string().optional().default(''),
  openingCashBalance: z.coerce.number().min(0).optional().default(0),
  openingBankBalance: z.coerce.number().min(0).optional().default(0),
  bankAccountName: z.string().optional().default('Current Bank Account'),
});

async function createCompanyWithOwner(reqBody) {
  const data = setupSchema.parse(reqBody);
  const cleanMobile = data.mobile.trim();
  const cleanEmail = (data.email || '').trim().toLowerCase();

  const existingUser = await User.findOne({
    $or: [{ mobile: cleanMobile }, ...(cleanEmail ? [{ email: cleanEmail }] : [])],
  }).lean();
  if (existingUser) {
    throw new AppError('A user with this mobile number or email already exists', 409);
  }

  const passwordHash = await bcrypt.hash(data.password, 10);

  try {
    const { owner, profile } = await runInTransaction(async (session) => {
      const [createdProfile] = await BusinessProfile.create(
        [
          {
            shopName: data.shopName.trim(),
            legalName: data.shopName.trim(),
            gstin: (data.gstin || '').trim().toUpperCase(),
            state: data.state.trim(),
            city: (data.city || '').trim(),
            phone: (data.phone || cleanMobile).trim(),
            email: cleanEmail,
            address: (data.address || '').trim(),
            openingCashBalance: data.openingCashBalance,
            openingBankBalance: data.openingBankBalance,
            bankAccountName: (data.bankAccountName || 'Current Bank Account').trim(),
          },
        ],
        { session }
      );

      const [createdOwner] = await User.create(
        [
          {
            company: createdProfile._id,
            name: data.ownerName.trim(),
            mobile: cleanMobile,
            email: cleanEmail,
            passwordHash,
            role: 'Owner',
            permissions: { ...FULL_OWNER_PERMISSIONS },
            active: true,
          },
        ],
        { session }
      );

      return { owner: createdOwner, profile: createdProfile };
    });

    const token = signToken(owner);
    return {
      token,
      user: sanitizeUser(owner),
      profile,
    };
  } catch (err) {
    if (err?.code === 11000) {
      throw new AppError('A user with this mobile number or email already exists', 409);
    }
    throw err;
  }
}

/**
 * POST /api/v1/auth/setup
 * One-time initialization of Owner account + Business Profile on an empty DB.
 */
export const setupInitialOwner = asyncHandler(async (req, res) => {
  const existingUsers = await User.countDocuments();
  if (existingUsers > 0) {
    throw new AppError('System is already initialized. Please sign in.', 409);
  }

  const result = await createCompanyWithOwner(req.body);
  res.status(201).json(result);
});

/**
 * POST /api/v1/auth/register-company
 * Public registration of a brand-new independent company + Owner account.
 */
export const registerCompany = asyncHandler(async (req, res) => {
  const result = await createCompanyWithOwner(req.body);
  res.status(201).json(result);
});

const loginSchema = z.object({
  mobile: z.string().trim().min(1, 'Mobile or email is required'),
  password: z.string().min(1, 'Password is required'),
});

/**
 * POST /api/v1/auth/login
 */
export const login = asyncHandler(async (req, res) => {
  const { mobile, password } = loginSchema.parse(req.body);
  const identifier = mobile.trim();

  const user = await User.findOne({
    $or: [{ mobile: identifier }, { email: identifier.toLowerCase() }],
  }).select('+passwordHash');

  if (!user || !user.active) {
    throw new AppError('Invalid credentials or inactive account', 401);
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    throw new AppError('Invalid credentials', 401);
  }

  if (!user.company) {
    throw new AppError('Account is missing company assignment', 401);
  }

  const profile = await BusinessProfile.findById(user.company).lean();
  const token = signToken(user);
  res.json({
    token,
    user: sanitizeUser(user),
    profile,
  });
});

/**
 * GET /api/v1/auth/me
 */
export const getMe = asyncHandler(async (req, res) => {
  const profile = await BusinessProfile.findById(req.user.company).lean();
  res.json({
    user: sanitizeUser(req.user),
    profile,
  });
});

const updateMyProfileSchema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters').optional(),
  email: z.string().trim().email('Valid email is required').optional().or(z.literal('')),
  avatarUrl: z.string().trim().optional(),
  avatarPublicId: z.string().trim().optional(),
});

/**
 * PUT /api/v1/auth/me/profile
 */
export const updateMyProfile = asyncHandler(async (req, res) => {
  const data = updateMyProfileSchema.parse(req.body);
  const user = await User.findById(req.user._id);
  if (!user || !user.active) {
    throw new AppError('User not found', 404);
  }

  const nextEmail = data.email !== undefined ? data.email.trim().toLowerCase() : undefined;
  if (nextEmail !== undefined && nextEmail !== '' && nextEmail !== user.email) {
    const duplicate = await User.findOne({ _id: { $ne: user._id }, email: nextEmail }).lean();
    if (duplicate) {
      throw new AppError('A user with this email already exists', 409);
    }
  }

  const prevAvatarPublicId = user.avatarPublicId || '';
  if (data.name !== undefined) user.name = data.name;
  if (nextEmail !== undefined) user.email = nextEmail;
  if (data.avatarUrl !== undefined) user.avatarUrl = data.avatarUrl;
  if (data.avatarPublicId !== undefined) user.avatarPublicId = data.avatarPublicId;

  await user.save();
  if (prevAvatarPublicId && data.avatarPublicId !== undefined && data.avatarPublicId !== prevAvatarPublicId) {
    await destroyCloudinaryImage(prevAvatarPublicId);
  }

  res.json({ user: sanitizeUser(user) });
});
