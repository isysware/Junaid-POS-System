import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'validation.usernameRequired'),
  password: z.string().min(1, 'validation.passwordRequired'),
});

export type LoginInput = z.infer<typeof loginSchema>;

export const isValidIanaTimezone = (tz: string): boolean => {
  if (!tz || !tz.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-PK', { timeZone: tz }).format();
    return true;
  } catch {
    return false;
  }
};

export const languageSettingsSchema = z.object({
  language: z.enum(['en', 'ur']),
  timezone: z.string().trim().refine(isValidIanaTimezone, {
    message: 'validation.invalidTimezone',
  }),
});

export type LanguageSettingsInput = z.infer<typeof languageSettingsSchema>;

const LOGO_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i;

export const companyProfileSchema = z.object({
  businessName: z.string().trim().min(1, 'validation.businessNameRequired').max(120),
  businessNameUr: z.string().trim().max(120).default(''),
  address: z.string().trim().max(240).default(''),
  addressUr: z.string().trim().max(240).default(''),
  phone: z.string().trim().max(40).default(''),
  email: z
    .string()
    .trim()
    .refine((v) => v === '' || z.string().email().safeParse(v).success, {
      message: 'validation.invalidEmail',
    })
    .default(''),
  logoDataUrl: z
    .string()
    .refine((v) => v === '' || LOGO_DATA_URL_REGEX.test(v), {
      message: 'validation.invalidLogoFormat',
    })
    .default(''),
});

export type CompanyProfileInput = z.infer<typeof companyProfileSchema>;
