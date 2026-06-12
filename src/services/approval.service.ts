import dayjs from 'dayjs';
import { db } from '../database';
import { ApprovalFlow, ApprovalStep, ApprovalStatus } from '../types';
import { getConfig } from '../utils/response';
import { notificationService } from './notification.service';
import { depositService } from './deposit.service';
import { extractionService } from './extraction.service';
import { loanService } from './loan.service';

export interface CreateApprovalFlowRequest {
  businessType: 'deposit' | 'extraction' | 'loan';
  businessId: string;
  approverChain: { approverId: string; approverName: string }[];
}

const BUSINESS_TYPE_NAMES: Record<string, string> = {
  deposit: '缴存申报',
  extraction: '提取申请',
  loan: '贷款申请'
};

export class ApprovalService {
  private config = getConfig();

  getNextLevelApprover(
    currentLevel: number,
    chain: { approverId: string; approverName: string }[]
  ): { approverId: string; approverName: string } | null {
    if (currentLevel < chain.length) {
      return chain[currentLevel];
    }
    if (currentLevel < 3) {
      return { approverId: 'SUPERVISOR', approverName: '上级主管' };
    }
    return null;
  }

  async createFlow(request: CreateApprovalFlowRequest): Promise<ApprovalFlow> {
    const now = dayjs();
    const approvers: ApprovalStep[] = request.approverChain.map((approver, index) => ({
      level: index + 1,
      approverId: approver.approverId,
      approverName: approver.approverName,
      status: index === 0 ? 'pending' : 'pending',
      assignTime: index === 0 ? now.format('YYYY-MM-DD HH:mm:ss') : '',
      deadline: index === 0 ? now.add(this.config.APPROVAL_TIMEOUT_HOURS, 'hour').format('YYYY-MM-DD HH:mm:ss') : ''
    }));

    if (approvers.length > 0) {
      approvers[0].status = 'pending';
    }

    const flow: ApprovalFlow = {
      id: db.generateId('AF'),
      businessType: request.businessType,
      businessId: request.businessId,
      currentLevel: 1,
      maxLevel: request.approverChain.length,
      approvers,
      status: 'pending',
      createTime: now.format('YYYY-MM-DD HH:mm:ss'),
      lastUpdateTime: now.format('YYYY-MM-DD HH:mm:ss')
    };

    db.approvalFlows.push(flow);

    if (approvers.length > 0) {
      await notificationService.pushApprovalReminder(
        approvers[0].approverId,
        BUSINESS_TYPE_NAMES[request.businessType],
        request.businessId
      );
    }

    return flow;
  }

  async checkAndHandleTimeout(): Promise<ApprovalFlow[]> {
    const now = dayjs();
    const timeoutFlows: ApprovalFlow[] = [];

    for (const flow of db.approvalFlows) {
      if (flow.status !== 'pending') continue;

      const currentStep = flow.approvers.find(s => s.level === flow.currentLevel);
      if (!currentStep || currentStep.status !== 'pending') continue;
      if (!currentStep.deadline) continue;

      if (now.isAfter(dayjs(currentStep.deadline))) {
        currentStep.status = 'timeout';
        currentStep.comment = '审批超时，自动转交上级';

        const nextLevelIndex = flow.currentLevel;
        if (nextLevelIndex < flow.approvers.length) {
          const nextStep = flow.approvers[nextLevelIndex];
          nextStep.status = 'pending';
          nextStep.assignTime = now.format('YYYY-MM-DD HH:mm:ss');
          nextStep.deadline = now.add(this.config.APPROVAL_TIMEOUT_HOURS, 'hour').format('YYYY-MM-DD HH:mm:ss');
          flow.currentLevel = nextLevelIndex + 1;

          await notificationService.pushApprovalReminder(
            nextStep.approverId,
            BUSINESS_TYPE_NAMES[flow.businessType],
            flow.businessId,
            true
          );
        } else {
          flow.status = 'transferred';
        }

        flow.lastUpdateTime = now.format('YYYY-MM-DD HH:mm:ss');
        timeoutFlows.push(flow);
      }
    }

    return timeoutFlows;
  }

  async approve(flowId: string, approverId: string, comment?: string): Promise<ApprovalFlow> {
    const flow = db.approvalFlows.find(f => f.id === flowId);
    if (!flow) {
      throw new Error('审批流程不存在');
    }
    if (flow.status !== 'pending') {
      throw new Error(`审批流程状态为${flow.status}，无法审批`);
    }

    const currentStep = flow.approvers.find(s => s.level === flow.currentLevel);
    if (!currentStep) {
      throw new Error('未找到当前审批环节');
    }
    if (currentStep.approverId !== approverId) {
      throw new Error('您不是当前环节的审批人');
    }

    currentStep.status = 'approved';
    currentStep.approveTime = dayjs().format('YYYY-MM-DD HH:mm:ss');
    currentStep.comment = comment;

    const nextLevelIndex = flow.currentLevel;

    if (nextLevelIndex >= flow.approvers.length) {
      flow.status = 'approved';
      await this.handleBusinessApproved(flow);
    } else {
      const nextStep = flow.approvers[nextLevelIndex];
      nextStep.status = 'pending';
      nextStep.assignTime = dayjs().format('YYYY-MM-DD HH:mm:ss');
      nextStep.deadline = dayjs().add(this.config.APPROVAL_TIMEOUT_HOURS, 'hour').format('YYYY-MM-DD HH:mm:ss');
      flow.currentLevel = nextLevelIndex + 1;

      await notificationService.pushApprovalReminder(
        nextStep.approverId,
        BUSINESS_TYPE_NAMES[flow.businessType],
        flow.businessId
      );
    }

    flow.lastUpdateTime = dayjs().format('YYYY-MM-DD HH:mm:ss');
    return flow;
  }

  async reject(flowId: string, approverId: string, reason: string): Promise<ApprovalFlow> {
    const flow = db.approvalFlows.find(f => f.id === flowId);
    if (!flow) {
      throw new Error('审批流程不存在');
    }
    if (flow.status !== 'pending') {
      throw new Error(`审批流程状态为${flow.status}，无法审批`);
    }

    const currentStep = flow.approvers.find(s => s.level === flow.currentLevel);
    if (!currentStep) {
      throw new Error('未找到当前审批环节');
    }
    if (currentStep.approverId !== approverId) {
      throw new Error('您不是当前环节的审批人');
    }

    currentStep.status = 'rejected';
    currentStep.approveTime = dayjs().format('YYYY-MM-DD HH:mm:ss');
    currentStep.comment = reason;

    flow.status = 'rejected';
    flow.lastUpdateTime = dayjs().format('YYYY-MM-DD HH:mm:ss');

    await this.handleBusinessRejected(flow, reason);

    return flow;
  }

  private async handleBusinessApproved(flow: ApprovalFlow) {
    switch (flow.businessType) {
      case 'deposit':
        await depositService.confirmDeclaration(flow.businessId);
        break;
      case 'extraction':
        await extractionService.approveApplication(flow.businessId, flow.approvers[flow.approvers.length - 1].approverId);
        break;
      case 'loan':
        await loanService.approveApplication(flow.businessId, flow.approvers[flow.approvers.length - 1].approverId);
        break;
    }
  }

  private async handleBusinessRejected(flow: ApprovalFlow, reason: string) {
    switch (flow.businessType) {
      case 'extraction': {
        const lastApprover = flow.approvers.find(s => s.status === 'rejected');
        if (lastApprover) {
          await extractionService.rejectApplication(flow.businessId, lastApprover.approverId, reason);
        }
        break;
      }
      case 'loan': {
        const lastApprover = flow.approvers.find(s => s.status === 'rejected');
        if (lastApprover) {
          await loanService.rejectApplication(flow.businessId, lastApprover.approverId, reason);
        }
        break;
      }
    }
  }

  async urge(flowId: string): Promise<ApprovalFlow> {
    const flow = db.approvalFlows.find(f => f.id === flowId);
    if (!flow) {
      throw new Error('审批流程不存在');
    }

    const currentStep = flow.approvers.find(s => s.level === flow.currentLevel);
    if (currentStep && currentStep.status === 'pending') {
      await notificationService.pushApprovalReminder(
        currentStep.approverId,
        BUSINESS_TYPE_NAMES[flow.businessType],
        flow.businessId,
        true
      );
    }

    return flow;
  }

  getFlows(businessType?: string, status?: ApprovalStatus, approverId?: string) {
    return db.approvalFlows.filter(f => {
      if (businessType && f.businessType !== businessType) return false;
      if (status && f.status !== status) return false;
      if (approverId) {
        const currentStep = f.approvers.find(s => s.level === f.currentLevel);
        if (!currentStep || currentStep.approverId !== approverId) return false;
      }
      return true;
    }).sort((a, b) => b.lastUpdateTime.localeCompare(a.lastUpdateTime));
  }

  getFlowDetail(flowId: string) {
    return db.approvalFlows.find(f => f.id === flowId);
  }
}

export const approvalService = new ApprovalService();
