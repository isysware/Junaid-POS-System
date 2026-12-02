import { Request, Response } from 'express';

export function getRootStatus(_req: Request, res: Response): void {
  res.status(200).json({
    status: 'ok',
    message: 'ERP Backend server is running',
    docs: '/docs',
    health: '/health',
  });
}
