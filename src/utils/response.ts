export interface ApiResponse<T = any> {
  success: boolean;
  code: number;
  message: string;
  data?: T;
  timestamp: string;
}

export function success<T>(data?: T, message: string = '操作成功'): ApiResponse<T> {
  return {
    success: true,
    code: 200,
    message,
    data,
    timestamp: new Date().toISOString()
  };
}

export function error(message: string, code: number = 400): ApiResponse {
  return {
    success: false,
    code,
    message,
    timestamp: new Date().toISOString()
  };
}

export function getConfig() {
  return {
    MIN_BASE_AMOUNT: 2590,
    MAX_BASE_AMOUNT: 36549,
    MIN_RATIO: 0.05,
    MAX_RATIO: 0.12,
    MIN_CONTINUOUS_MONTHS_LOAN: 12,
    MAX_LOAN_RATIO_FIRST_HOME: 0.7,
    MAX_LOAN_RATIO_SECOND_HOME: 0.4,
    MAX_LOAN_AMOUNT_CAP: 1200000,
    BASE_INTEREST_RATE: 0.031,
    SECOND_HOME_RATE_PREMIUM: 0.005,
    OVERDUE_PENALTY_RATE: 0.0005,
    APPROVAL_TIMEOUT_HOURS: 4,
    REPAYMENT_REMINDER_DAYS: 3,
    DAILY_REPORT_HOUR: 0
  };
}
