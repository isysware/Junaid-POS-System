import { Router } from 'express';
import { READ_ACCESS } from '../../common/security/readAccess';
import { forCostViewer } from '../../common/security/sensitiveData';
import { z } from 'zod';
import { validateZod } from '../../common/validation/zodValidate';
import {
  extractRequestId,
  requireAnyRoutePermission,
  requireAuth,
} from '../../middleware/auth';
import { postSaleReturnSchema, postSaleSchema } from '../../shared';
import {
  getLastSoldRates,
  getSaleById,
  listSales,
  postSale,
  postSaleReturn,
} from './sales.service';

const listSalesQuerySchema = z.object({
  contactId: z.string().trim().optional(),
  saleType: z.enum(['retail', 'wholesale']).optional(),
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

export const salesRouter = Router();

salesRouter.use(requireAuth);

salesRouter.get(
  '/',
  requireAnyRoutePermission(READ_ACCESS.sales),
  validateZod(listSalesQuerySchema, 'query'),
  async (req, res, next) => {
    try {
      const sales = await listSales(
        req.validatedQuery as {
          contactId?: string;
          saleType?: 'retail' | 'wholesale';
          fromDate?: string;
          toDate?: string;
          search?: string;
          includeOpening?: boolean;
        },
      );
      res.status(200).json({ sales: forCostViewer(req.auth!, sales) });
    } catch (error) {
      next(error);
    }
  },
);

salesRouter.get(
  '/last-rates',
  requireAnyRoutePermission(READ_ACCESS.lastSoldRates),
  async (_req, res, next) => {
    try {
      const rates = await getLastSoldRates();
      res.status(200).json({ rates });
    } catch (error) {
      next(error);
    }
  },
);

salesRouter.get(
  '/:id',
  requireAnyRoutePermission(['cashSale', 'creditSale', 'saleHistory', 'returnItem22', 'returnInvoice22']),
  validateZod(idParamSchema, 'params'),
  async (req, res, next) => {
    try {
      const sale = await getSaleById(String(req.params.id));
      res.status(200).json({ sale: forCostViewer(req.auth!, sale) });
    } catch (error) {
      next(error);
    }
  },
);

salesRouter.post(
  '/',
  requireAnyRoutePermission(['cashSale', 'creditSale']),
  validateZod(postSaleSchema),
  async (req, res, next) => {
    try {
      const result = await postSale(req.body, req.auth!, {
        requestId: extractRequestId(req) ?? undefined,
        ipAddress: req.ip,
      });
      res.status(result.statusCode).json({
        replayed: result.replayed,
        sale: forCostViewer(req.auth!, result.data),
      });
    } catch (error) {
      next(error);
    }
  },
);

salesRouter.post(
  '/returns',
  requireAnyRoutePermission(['returnItem22', 'returnInvoice22']),
  validateZod(
    postSaleReturnSchema.extend({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.invalidDate').optional(),
    }),
  ),
  async (req, res, next) => {
    try {
      const result = await postSaleReturn(req.body, req.auth!, {
        requestId: extractRequestId(req) ?? undefined,
        ipAddress: req.ip,
      });
      res.status(result.statusCode).json({
        replayed: result.replayed,
        returnEvent: forCostViewer(req.auth!, result.data),
      });
    } catch (error) {
      next(error);
    }
  },
);
