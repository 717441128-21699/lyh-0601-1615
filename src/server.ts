import app from './app';
import { scheduler } from './services/scheduler.service';

const PORT = process.env.PORT || 3000;

const server = app.listen(PORT, () => {
  console.log('');
  console.log('╔══════════════════════════════════════════════════════════╗');
  console.log('║       智慧公积金综合管理系统后端 API 服务已启动          ║');
  console.log('╠══════════════════════════════════════════════════════════╣');
  console.log(`║  服务地址: http://localhost:${PORT}                         ║`);
  console.log(`║  健康检查: http://localhost:${PORT}/api/health              ║`);
  console.log('╠══════════════════════════════════════════════════════════╣');
  console.log('║  API 模块:                                               ║');
  console.log('║    /api/deposit     - 单位缴存申报                       ║');
  console.log('║    /api/extraction  - 个人提取申请                       ║');
  console.log('║    /api/loan        - 贷款申请与审批                     ║');
  console.log('║    /api/approval    - 多级审批流程                       ║');
  console.log('║    /api/repayment   - 还款管理与催收                     ║');
  console.log('║    /api/report      - 资金运行报表统计                   ║');
  console.log('║    /api/notifications - 通知推送与查询                   ║');
  console.log('╚══════════════════════════════════════════════════════════╝');
  console.log('');

  scheduler.start();
});

const shutdown = (signal: string) => {
  console.log(`\n收到 ${signal} 信号，正在关闭服务...`);
  scheduler.stop();
  server.close(() => {
    console.log('服务已关闭');
    process.exit(0);
  });
  setTimeout(() => {
    console.error('强制关闭');
    process.exit(1);
  }, 5000);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
