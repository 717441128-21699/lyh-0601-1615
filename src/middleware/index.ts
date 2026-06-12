import { Request, Response, NextFunction } from 'express';
import { error, ApiResponse } from '../utils/response';

export function errorHandler(err: Error, req: Request, res: Response, next: NextFunction) {
  console.error('[Error]', err.message);
  const response: ApiResponse = error(err.message || '服务器内部错误', 500);
  res.status(500).json(response);
}

export function notFoundHandler(req: Request, res: Response, next: NextFunction) {
  const response: ApiResponse = error(`请求路径不存在: ${req.method} ${req.path}`, 404);
  res.status(404).json(response);
}

export function requestLogger(req: Request, res: Response, next: NextFunction) {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
}

export function validateBody(schema: Record<string, 'string' | 'number' | 'boolean' | 'object' | 'array'>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const errors: string[] = [];
    for (const [field, type] of Object.entries(schema)) {
      if (!(field in req.body)) {
        errors.push(`缺少必填字段: ${field}`);
      } else if (type === 'array' && !Array.isArray(req.body[field])) {
        errors.push(`字段 ${field} 应为数组类型`);
      } else if (type !== 'array' && typeof req.body[field] !== type) {
        errors.push(`字段 ${field} 应为 ${type} 类型`);
      }
    }
    if (errors.length > 0) {
      return res.status(400).json(error(errors.join('; ')));
    }
    next();
  };
}
