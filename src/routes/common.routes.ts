import { Router, Request, Response } from 'express';
import { success, error } from '../utils/response';
import { notificationService } from '../services/notification.service';
import { db } from '../database';

const router = Router();

router.get('/:targetId', async (req: Request, res: Response) => {
  const isRead = req.query.isRead === undefined ? undefined : req.query.isRead === 'true';
  const list = await notificationService.getNotifications(req.params.targetId, isRead);
  res.json(success(list));
});

router.post('/:id/read', async (req: Request, res: Response) => {
  const notification = await notificationService.markAsRead(req.params.id);
  if (!notification) {
    return res.status(404).json(error('通知不存在'));
  }
  res.json(success(notification, '已标记为已读'));
});

router.post('/push', async (req: Request, res: Response) => {
  try {
    const { targetType, targetId, type, title, content, channels } = req.body;
    const notification = await notificationService.push(
      targetType, targetId, type, title, content, channels
    );
    res.json(success(notification, '通知已推送'));
  } catch (e: any) {
    res.status(400).json(error(e.message));
  }
});

router.get('/data/units', (_req: Request, res: Response) => {
  res.json(success(db.units));
});

router.get('/data/personals', (_req: Request, res: Response) => {
  res.json(success(db.personals));
});

router.get('/data/accounts', (_req: Request, res: Response) => {
  res.json(success(db.accounts));
});

router.get('/data/officers', (_req: Request, res: Response) => {
  res.json(success(db.creditOfficers));
});

router.get('/account/:ownerId', (req: Request, res: Response) => {
  const accounts = db.accounts.filter(a => a.ownerId === req.params.ownerId);
  const personal = db.personals.find(p => p.id === req.params.ownerId);
  const unit = db.units.find(u => u.id === req.params.ownerId);
  res.json(success({ accounts, personal, unit }));
});

export default router;
