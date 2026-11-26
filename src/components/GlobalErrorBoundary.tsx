import React from "react";
import { clearCorruptedReadPlusCacheAndReload } from "../utils/safeStorage";

interface GlobalErrorBoundaryProps {
  children: React.ReactNode;
}

interface GlobalErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
  errorStack: string;
}

export class GlobalErrorBoundary extends React.Component<
  GlobalErrorBoundaryProps,
  GlobalErrorBoundaryState
> {
  constructor(props: GlobalErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: "",
      errorStack: "",
    };
  }

  static getDerivedStateFromError(error: Error): GlobalErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Đã xảy ra lỗi không mong muốn khi hiển thị giao diện.",
      errorStack: error?.stack || "",
    };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("GlobalErrorBoundary bắt được lỗi ứng dụng:", error, errorInfo);
    if (error?.stack && !this.state.errorStack) {
      this.setState({
        errorStack: `${error.stack}\n${errorInfo?.componentStack || ""}`.trim(),
      });
    }
  }

  handleClearCacheAndReload = () => {
    clearCorruptedReadPlusCacheAndReload();
  };

  handleSimpleReload = () => {
    this.setState({ hasError: false, errorMessage: "", errorStack: "" });
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] text-slate-900 flex items-center justify-center p-4 font-sans">
          <div className="max-w-lg w-full bg-white rounded-3xl border border-emerald-200 shadow-xl p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-[#1B4332] flex items-center justify-center mx-auto font-serif font-extrabold text-2xl shadow-xs">
              R+
            </div>

            <div className="space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-[11px] font-bold uppercase tracking-wider border border-emerald-200">
                BẢO VỆ TƯƠNG THÍCH THIẾT BỊ · READ+
              </span>
              <h1 className="text-xl sm:text-2xl font-serif font-bold text-slate-900">
                Phát hiện sự cố hiển thị giao diện
              </h1>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                Hệ thống đã chặn màn hình trắng và ghi nhận chi tiết lỗi dưới đây. Hãy bấm nút{" "}
                <strong>Khôi phục &amp; Xóa dữ liệu lỗi</strong> để làm mới sạch sẽ ứng dụng.
              </p>
            </div>

            {(this.state.errorMessage || this.state.errorStack) && (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-left space-y-2 max-h-56 overflow-y-auto">
                <p className="text-xs font-mono font-bold text-rose-700 break-words">
                  Lỗi (error.message): {this.state.errorMessage}
                </p>
                {this.state.errorStack && (
                  <pre className="text-[10px] font-mono text-slate-600 whitespace-pre-wrap break-words leading-relaxed">
                    {this.state.errorStack}
                  </pre>
                )}
              </div>
            )}

            <div className="space-y-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleClearCacheAndReload}
                className="w-full py-3.5 px-5 rounded-2xl bg-[#1B4332] hover:bg-[#2D6A4F] active:scale-[0.99] text-white font-bold text-sm shadow-md transition-all cursor-pointer"
              >
                Khôi phục giao diện &amp; Tải lại
              </button>

              <button
                type="button"
                onClick={this.handleSimpleReload}
                className="w-full py-2.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs transition-colors cursor-pointer"
              >
                Thử tải lại trang nhanh
              </button>
            </div>

            <p className="text-[11px] text-slate-400 leading-normal">
              Hỗ trợ tương thích 100% với trình duyệt Zalo, Messenger, Safari iOS và Chrome Android.
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export const ErrorBoundary = GlobalErrorBoundary;
export default GlobalErrorBoundary;
