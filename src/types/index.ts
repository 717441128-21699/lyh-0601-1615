export type AccountType = 'unit' | 'personal';
export type ApprovalStatus = 'pending' | 'approved' | 'rejected' | 'transferred';
export type ExtractionType = 'purchase' | 'rent' | 'retirement' | 'medical' | 'decoration';
export type LoanType = 'first_home' | 'second_home' | 'refinance';
export type RepaymentStatus = 'normal' | 'overdue' | 'paid_off';
export type NotificationType = 'deposit' | 'extraction' | 'loan' | 'approval' | 'repayment' | 'system';
export type NotificationChannel = 'sms' | 'email' | 'app_push';

export interface Unit {
  id: string;
  name: string;
  creditCode: string;
  branchId: string;
  contactName: string;
  contactPhone: string;
  registerDate: string;
  status: 'active' | 'inactive';
}

export interface Personal {
  id: string;
  idCard: string;
  name: string;
  phone: string;
  unitId: string;
  branchId: string;
  creditScore: number;
  registerDate: string;
  status: 'active' | 'inactive' | 'sealed';
}

export interface Account {
  id: string;
  ownerId: string;
  accountType: AccountType;
  balance: number;
  baseAmount: number;
  personalRatio: number;
  unitRatio: number;
  continuousDepositMonths: number;
  lastDepositDate: string;
  totalDeposited: number;
  totalExtracted: number;
}

export interface DepositRecord {
  id: string;
  unitId: string;
  personalId?: string;
  period: string;
  baseAmount: number;
  personalRatio: number;
  unitRatio: number;
  personalAmount: number;
  unitAmount: number;
  totalAmount: number;
  status: 'pending' | 'confirmed' | 'rejected';
  submitDate: string;
  confirmDate?: string;
  remark?: string;
}

export interface DepositDeclaration {
  id: string;
  unitId: string;
  period: string;
  totalEmployees: number;
  totalBaseAmount: number;
  totalAmount: number;
  records: DepositRecord[];
  status: ApprovalStatus;
  submitDate: string;
  approverId?: string;
  approveDate?: string;
  rejectReason?: string;
}

export interface ExtractionApplication {
  id: string;
  personalId: string;
  extractionType: ExtractionType;
  applyAmount: number;
  materials: Record<string, string>;
  eligibleAmount: number;
  status: ApprovalStatus;
  submitDate: string;
  rejectReason?: string;
  approverId?: string;
  approveDate?: string;
}

export interface LoanApplication {
  id: string;
  personalId: string;
  loanType: LoanType;
  applyAmount: number;
  applyTerm: number;
  houseAssessmentPrice: number;
  houseAddress: string;
  maxLoanAmount: number;
  interestRate: number;
  monthlyPayment: number;
  totalInterest: number;
  status: ApprovalStatus;
  submitDate: string;
  preAuditReport?: PreAuditReport;
  approverId?: string;
  approveDate?: string;
  rejectReason?: string;
}

export interface PreAuditReport {
  id: string;
  loanApplicationId: string;
  continuousMonths: number;
  creditScore: number;
  houseAssessmentPrice: number;
  maxLoanByDeposit: number;
  maxLoanByHouse: number;
  finalMaxLoan: number;
  interestRate: number;
  riskLevel: 'low' | 'medium' | 'high';
  suggestion: string;
  generateDate: string;
}

export interface ApprovalFlow {
  id: string;
  businessType: 'deposit' | 'extraction' | 'loan';
  businessId: string;
  currentLevel: number;
  maxLevel: number;
  approvers: ApprovalStep[];
  status: ApprovalStatus;
  createTime: string;
  lastUpdateTime: string;
}

export interface ApprovalStep {
  level: number;
  approverId: string;
  approverName: string;
  status: 'pending' | 'approved' | 'rejected' | 'transferred' | 'timeout';
  assignTime: string;
  deadline: string;
  approveTime?: string;
  comment?: string;
}

export interface Loan {
  id: string;
  applicationId: string;
  personalId: string;
  principal: number;
  interestRate: number;
  termMonths: number;
  monthlyPayment: number;
  totalInterest: number;
  totalPayment: number;
  remainingPrincipal: number;
  status: RepaymentStatus;
  disburseDate: string;
  repaymentPlan: RepaymentPlanItem[];
}

export interface RepaymentPlanItem {
  period: number;
  dueDate: string;
  principalPayment: number;
  interestPayment: number;
  totalPayment: number;
  remainingPrincipal: number;
  status: 'pending' | 'paid' | 'overdue';
  actualPayDate?: string;
  penalty?: number;
}

export interface CollectionTask {
  id: string;
  loanId: string;
  personalId: string;
  overdueAmount: number;
  overdueDays: number;
  penalty: number;
  assigneeId: string;
  assigneeName: string;
  status: 'pending' | 'processing' | 'completed';
  createTime: string;
  lastFollowTime?: string;
  remark?: string;
}

export interface FundReport {
  id: string;
  reportDate: string;
  branchId?: string;
  totalDeposit: number;
  totalExtraction: number;
  totalLoanDisburse: number;
  overdueRate: number;
  depositCount: number;
  extractionCount: number;
  loanCount: number;
  overdueCount: number;
  generateTime: string;
}

export interface Notification {
  id: string;
  targetType: 'unit' | 'personal';
  targetId: string;
  type: NotificationType;
  title: string;
  content: string;
  channel: NotificationChannel[];
  isRead: boolean;
  createTime: string;
  readTime?: string;
}

export interface Branch {
  id: string;
  name: string;
  code: string;
  address: string;
  managerName: string;
  managerPhone: string;
}

export interface CreditOfficer {
  id: string;
  name: string;
  phone: string;
  branchId: string;
  taskCount: number;
}
