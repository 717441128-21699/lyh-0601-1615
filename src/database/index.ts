import { v4 as uuidv4 } from 'uuid';
import dayjs from 'dayjs';
import {
  Unit, Personal, Account, DepositRecord, DepositDeclaration,
  ExtractionApplication, LoanApplication, PreAuditReport,
  ApprovalFlow, Loan, RepaymentPlanItem, CollectionTask,
  FundReport, Notification, Branch, CreditOfficer
} from '../types';

class Database {
  private static instance: Database;

  branches: Branch[] = [];
  units: Unit[] = [];
  personals: Personal[] = [];
  accounts: Account[] = [];
  depositRecords: DepositRecord[] = [];
  depositDeclarations: DepositDeclaration[] = [];
  extractionApplications: ExtractionApplication[] = [];
  loanApplications: LoanApplication[] = [];
  preAuditReports: PreAuditReport[] = [];
  approvalFlows: ApprovalFlow[] = [];
  loans: Loan[] = [];
  collectionTasks: CollectionTask[] = [];
  fundReports: FundReport[] = [];
  notifications: Notification[] = [];
  creditOfficers: CreditOfficer[] = [];

  private constructor() {
    this.seedData();
  }

  static getInstance(): Database {
    if (!Database.instance) {
      Database.instance = new Database();
    }
    return Database.instance;
  }

  private seedData() {
    this.branches = [
      { id: 'B001', name: '市中心营业部', code: 'BR001', address: '市中心金融大道88号', managerName: '张经理', managerPhone: '13800000001' },
      { id: 'B002', name: '东区营业部', code: 'BR002', address: '东区科技路168号', managerName: '李经理', managerPhone: '13800000002' },
      { id: 'B003', name: '西区营业部', code: 'BR003', address: '西区建设路256号', managerName: '王经理', managerPhone: '13800000003' }
    ];

    this.units = [
      { id: 'U001', name: '智慧城市科技有限公司', creditCode: '91110000MA001ABC12', branchId: 'B001', contactName: '赵总', contactPhone: '13900000001', registerDate: '2020-01-15', status: 'active' },
      { id: 'U002', name: '绿色能源发展集团', creditCode: '91110000MA002DEF34', branchId: 'B002', contactName: '钱总', contactPhone: '13900000002', registerDate: '2019-06-20', status: 'active' }
    ];

    this.personals = [
      { id: 'P001', idCard: '110101199001011234', name: '孙小明', phone: '13700000001', unitId: 'U001', branchId: 'B001', creditScore: 850, registerDate: '2020-02-01', status: 'active' },
      { id: 'P002', idCard: '110101199203155678', name: '周小红', phone: '13700000002', unitId: 'U001', branchId: 'B001', creditScore: 780, registerDate: '2020-03-15', status: 'active' },
      { id: 'P003', idCard: '110101198805209012', name: '吴大壮', phone: '13700000003', unitId: 'U002', branchId: 'B002', creditScore: 920, registerDate: '2019-07-01', status: 'active' },
      { id: 'P004', idCard: '110101199508083456', name: '郑小丽', phone: '13700000004', unitId: 'U002', branchId: 'B002', creditScore: 650, registerDate: '2021-01-10', status: 'active' }
    ];

    this.accounts = [
      { id: 'A001', ownerId: 'U001', accountType: 'unit', balance: 500000, baseAmount: 0, personalRatio: 0, unitRatio: 0, continuousDepositMonths: 60, lastDepositDate: dayjs().subtract(1, 'month').format('YYYY-MM-DD'), totalDeposited: 2000000, totalExtracted: 1500000 },
      { id: 'A002', ownerId: 'U002', accountType: 'unit', balance: 800000, baseAmount: 0, personalRatio: 0, unitRatio: 0, continuousDepositMonths: 72, lastDepositDate: dayjs().subtract(1, 'month').format('YYYY-MM-DD'), totalDeposited: 3500000, totalExtracted: 2700000 },
      { id: 'A003', ownerId: 'P001', accountType: 'personal', balance: 180000, baseAmount: 15000, personalRatio: 0.12, unitRatio: 0.12, continuousDepositMonths: 56, lastDepositDate: dayjs().subtract(1, 'month').format('YYYY-MM-DD'), totalDeposited: 250000, totalExtracted: 70000 },
      { id: 'A004', ownerId: 'P002', accountType: 'personal', balance: 120000, baseAmount: 12000, personalRatio: 0.10, unitRatio: 0.10, continuousDepositMonths: 48, lastDepositDate: dayjs().subtract(1, 'month').format('YYYY-MM-DD'), totalDeposited: 180000, totalExtracted: 60000 },
      { id: 'A005', ownerId: 'P003', accountType: 'personal', balance: 350000, baseAmount: 20000, personalRatio: 0.12, unitRatio: 0.12, continuousDepositMonths: 70, lastDepositDate: dayjs().subtract(1, 'month').format('YYYY-MM-DD'), totalDeposited: 500000, totalExtracted: 150000 },
      { id: 'A006', ownerId: 'P004', accountType: 'personal', balance: 45000, baseAmount: 8000, personalRatio: 0.08, unitRatio: 0.08, continuousDepositMonths: 12, lastDepositDate: dayjs().subtract(1, 'month').format('YYYY-MM-DD'), totalDeposited: 60000, totalExtracted: 15000 }
    ];

    this.creditOfficers = [
      { id: 'C001', name: '陈信贷', phone: '13600000001', branchId: 'B001', taskCount: 3 },
      { id: 'C002', name: '林专员', phone: '13600000002', branchId: 'B001', taskCount: 2 },
      { id: 'C003', name: '黄经理', phone: '13600000003', branchId: 'B002', taskCount: 5 }
    ];
  }

  generateId(prefix: string): string {
    return `${prefix}${uuidv4().replace(/-/g, '').substring(0, 8).toUpperCase()}`;
  }
}

export const db = Database.getInstance();
