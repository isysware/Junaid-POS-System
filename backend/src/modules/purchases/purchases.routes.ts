import { Router } from 'express';
import { READ_ACCESS } from '../../common/security/readAccess';
import { z } from 'zod';
import { validateZod } from '../../common/validation/zodValidate';
import {
  extractRequestId,
  requireAnyRoutePermission,
  requireAuth,
  requireRoutePermission,
} from '../../middleware/auth';
import { postPurchaseReturnSchema, postPurchaseSchema } from '../../shared';
import {
  getPurchaseById,
  getSupplierPurchaseReferences,
  listPurchases,
  postPurchase,
  postPurchaseReturn,
} from './purchases.service';

const listPurchasesQuerySchema = z.object({
  contactId: z.string().trim().optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
  search: z.string().trim().optional(),
  includeOpening: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
});

const idParamSchema = z.object({
  id: z.string().trim().min(1),
});

const supplierIdParamSchema = z.object({
  contactId: z.string().trim().min(1),
});

export const purchasesRouter = Router();

purchasesRouter.use(requireAuth);

purchasesRouter.get(
  '/',
  requireAnyRoutePermission(READ_ACCESS.purchases),
  validateZod(listPurchasesQuerySchema, 'query'),
  async (req, res, next) => {
    try {
      const purchases = await listPurchases(
        req.validatedQuery as {
          contactId?: string;
          fromDate?: string;
          toDate?: string;
          search?: string;
          includeOpening?: boolean;
        },
      );
      res.status(200).json({ purchases });
    } catch (error) {
      next(error);
    }
  },
);

purchasesRouter.get(
  '/supplier-refs/:contactId',
  requireRoutePermission('purchase'),
  validateZod(supplierIdParamSchema, 'params'),
  async (req, res, next) => {
    try {
      const refs = await getSupplierPurchaseReferences(String(req.params.contactId));
      res.status(200).json(refs);
    } catch (error) {
      next(error);
    }
  },
);

purchasesRouter.get(
  '/:id',
  requireAnyRoutePermission(['purchase', 'purchaseHistory', 'purchaseReturns']),
  validateZod(idParamSchema, 'params'),
  async (req, res, next) => {
    try {
      const purchase = await getPurchaseById(String(req.params.id));
      res.status(200).json({ purchase });
    } catch (error) {
      next(error);
    }
  },
);

purchasesRouter.post(
  '/',
  requireRoutePermission('purchase'),
  validateZod(postPurchaseSchema),
  async (req, res, next) => {
    try {
      const result = await postPurchase(req.body, req.auth!, {
        requestId: extractRequestId(req) ?? undefined,
        ipAddress: req.ip,
      });
      res.status(result.statusCode).json({
        replayed: result.replayed,
        purchase: result.data,
      });
    } catch (error) {
      next(error);
    }
  },
);

purchasesRouter.post(
  '/returns',
  requireRoutePermission('purchaseReturns'),
  validateZod(postPurchaseReturnSchema),
  async (req, res, next) => {
    try {
      const result = await postPurchaseReturn(req.body, req.auth!, {
        requestId: extractRequestId(req) ?? undefined,
        ipAddress: req.ip,
      });
      res.status(result.statusCode).json({
        replayed: result.replayed,
        returnEvent: result.data,
      });
    } catch (error) {
      next(error);
    }
  },
);
