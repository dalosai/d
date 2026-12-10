import { CERT_STORES } from '@cryptoarm/contracts';
import { z } from 'zod';

export const managedCertificateSchema = z.object({
  store: z.enum(CERT_STORES),
  subject: z.string().min(1),
  issuer: z.string().min(1),
  serial: z.string().min(1),
  thumbprintSha1: z
    .string()
    .min(1)
    .regex(/^[0-9a-f]+$/i),
  thumbprintSha256: z
    .string()
    .min(1)
    .regex(/^[0-9a-f]+$/i),
  signatureAlgorithmOid: z.string().min(1),
  notBefore: z.string().datetime({ offset: true }),
  notAfter: z.string().datetime({ offset: true }),
  keyUsage: z.array(z.string()),
  hasPrivateKey: z.boolean(),
});
