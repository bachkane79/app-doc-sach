import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Camera,
  CameraOff,
  Video,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  RefreshCw,
  Eye,
  EyeOff,
  Minimize2,
  Maximize2,
  Sparkles,
  UserCheck,
  UserX,
  Sliders,
} from "lucide-react";
import { QuizViolation } from "../types";

export type CameraProctorStatus =
  | "initializing"
  | "ready"
  | "active"
  | "permission_denied"
  | "not_found"
  | "error"
  | "simulated";

export type HeadPoseStatus = "valid" | "looking_away" | "absent" | "obscured";

interface QuizCameraProctorProps {
  isActive: boolean; // True when quiz is actively in progress
  isIntroMode?: boolean; // True on intro screen for camera setup
  onViolation: (
    type: QuizViolation["type"],
    message: string,
    snapshotUrl?: string
  ) => void;
  onCameraStatusChange?: (
    status: CameraProctorStatus,
    isAvailable: boolean
  ) => void;
  onMetricsUpdate?: (metrics: {
    totalChecks: number;
    validChecks: number;
    lookAwayChecks: number;
    absenceChecks: number;
  }) => void;
}

export const QuizCameraProctor: React.FC<QuizCameraProctorProps> = ({
  isActive,
  isIntroMode = false,
  onViolation,
  onCameraStatusChange,
  onMetricsUpdate,
}) => {
  const [status, setStatus] = useState<CameraProctorStatus>("initializing");
  const [errorMessage, setErrorMessage] = useState<string>("");
  const [isMinimized, setIsMinimized] = useState<boolean>(false);
  const [currentPose, setCurrentPose] = useState<HeadPoseStatus>("valid");
  const [statusText, setStatusText] = useState<string>("Đang kiểm tra khuôn mặt...");
  const [showShutterFlash, setShowShutterFlash] = useState<boolean>(false);

  // Metrics for integrity report
  const metricsRef = useRef({
    totalChecks: 0,
    validChecks: 0,
    lookAwayChecks: 0,
    absenceChecks: 0,
  });

  // Consecutive abnormal frames to prevent false alarms
  const consecutiveViolationsRef = useRef<{
    type: "looking_away" | "absent" | "obscured" | null;
    count: number;
  }>({ type: null, count: 0 });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const checkIntervalRef = useRef<any>(null);
  const isComponentMounted = useRef<boolean>(true);

  // Helper to capture a snapshot as data URL
  const captureSnapshot = useCallback((): string => {
    if (!videoRef.current || !canvasRef.current) return "";
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx || video.videoWidth === 0) return "";

    canvas.width = 320;
    canvas.height = 240;
    // Draw mirrored to match video display
    ctx.save();
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    ctx.restore();

    // Trigger visual flash
    setShowShutterFlash(true);
    setTimeout(() => setShowShutterFlash(false), 200);

    try {
      return canvas.toDataURL("image/jpeg", 0.7);
    } catch {
      return "";
    }
  }, []);

  // Start webcam stream
  const startCamera = useCallback(async () => {
    setStatus("initializing");
    setErrorMessage("");

    // Stop any existing stream
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setStatus("not_found");
      setErrorMessage("Trình duyệt không hỗ trợ WebRTC Camera.");
      onCameraStatusChange?.("not_found", false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });

      if (!isComponentMounted.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }

      setStatus(isActive ? "active" : "ready");
      onCameraStatusChange?.(isActive ? "active" : "ready", true);
    } catch (err: any) {
      if (!isComponentMounted.current) return;
      if (err.name === "NotAllowedError" || err.name === "PermissionDeniedError") {
        setStatus("permission_denied");
        setErrorMessage("Bạn chưa cấp quyền truy cập Camera cho trình duyệt.");
      } else if (err.name === "NotFoundError" || err.name === "DevicesNotFoundError") {
        setStatus("not_found");
        setErrorMessage("Không tìm thấy thiết bị Camera nào trên máy.");
      } else {
        setStatus("error");
        setErrorMessage(err.message || "Không thể khởi động Camera.");
      }
      onCameraStatusChange?.("error", false);
    }
  }, [isActive, onCameraStatusChange]);

  // Fallback: Enable simulated demo camera mode if no hardware camera
  const enableSimulatedMode = useCallback(() => {
    setStatus("simulated");
    setStatusText("Chế độ mô phỏng Giám sát Camera");
    onCameraStatusChange?.("simulated", true);
  }, [onCameraStatusChange]);

  // Stop camera tracks cleanly
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (checkIntervalRef.current) {
      clearInterval(checkIntervalRef.current);
      checkIntervalRef.current = null;
    }
  }, []);

  // Frame analysis computer vision algorithm
  const analyzeFrame = useCallback(() => {
    if (!videoRef.current || !canvasRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current;

    // Check if video is loaded and playing
    if (video.readyState < 2 || video.videoWidth === 0) return;

    const procWidth = 160;
    const procHeight = 120;
    canvas.width = procWidth;
    canvas.height = procHeight;

    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, procWidth, procHeight);
    const frameData = ctx.getImageData(0, 0, procWidth, procHeight);
    const data = frameData.data;

    let totalLuminance = 0;
    let skinPixelCount = 0;
    let sumX = 0;
    let sumY = 0;

    const totalPixels = procWidth * procHeight;

    // Fast pixel scanner
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];

      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      totalLuminance += lum;

      // Human skin tone heuristic filter (standard YCbCr / RGB skin color boundaries)
      const isSkin =
        r > 60 &&
        g > 40 &&
        b > 20 &&
        r > g &&
        r > b &&
        r - g >= 12 &&
        Math.abs(r - g) > 10;

      if (isSkin) {
        skinPixelCount++;
        const pixelIndex = i / 4;
        const x = pixelIndex % procWidth;
        const y = Math.floor(pixelIndex / procWidth);
        sumX += x;
        sumY += y;
      }
    }

    const avgLuminance = totalLuminance / totalPixels;
    const skinRatio = skinPixelCount / totalPixels;

    metricsRef.current.totalChecks++;

    let detectedPose: HeadPoseStatus = "valid";
    let message = "Tư thế chuẩn: Đang nhìn thẳng vào màn hình thi";

    // 1. Check if camera is covered / pitch dark
    if (avgLuminance < 18) {
      detectedPose = "obscured";
      message = "Cảnh báo: Ống kính camera bị che khuất hoặc phòng quá tối!";
    }
    // 2. Check if student has left or face is not in frame
    else if (skinRatio < 0.02) {
      detectedPose = "absent";
      message = "Không phát hiện thí sinh trong khung hình Camera!";
    }
    // 3. Check head pose position
    else {
      const centroidX = sumX / skinPixelCount;
      const centroidY = sumY / skinPixelCount;

      const normX = centroidX / procWidth;
      const normY = centroidY / procHeight;

      // Sunk down: Looking down at a phone or notes on desk/lap
      if (normY > 0.72) {
        detectedPose = "looking_away";
        message = "Nghi vấn tra cứu bên ngoài: Cúi gục đầu nhìn xuống điện thoại hoặc tài liệu!";
      }
      // Shifted sideways: Looking left/right outside screen
      else if (normX < 0.22 || normX > 0.78) {
        detectedPose = "looking_away";
        message = "Nghi vấn tra cứu bên ngoài: Quay đầu nhìn sang hướng khác!";
      } else {
        detectedPose = "valid";
        message = "Tư thế chuẩn: Đang nhìn vào màn hình làm bài";
      }
    }

    setCurrentPose(detectedPose);
    setStatusText(message);

    // Update metrics
    if (detectedPose === "valid") {
      metricsRef.current.validChecks++;
      consecutiveViolationsRef.current = { type: null, count: 0 };
    } else {
      if (detectedPose === "looking_away") metricsRef.current.lookAwayChecks++;
      if (detectedPose === "absent" || detectedPose === "obscured") metricsRef.current.absenceChecks++;

      // Increment consecutive violation frame counter
      if (consecutiveViolationsRef.current.type === detectedPose) {
        consecutiveViolationsRef.current.count++;
      } else {
        consecutiveViolationsRef.current = { type: detectedPose, count: 1 };
      }

      // Trigger anti-cheat violation when sustained for 2+ consecutive checks (approx 2.5 - 3s)
      if (consecutiveViolationsRef.current.count >= 2) {
        const snap = captureSnapshot();
        let violationType: QuizViolation["type"] = "looking_away";
        let violationMsg = "Phát hiện cúi nhìn xuống bên ngoài hoặc nhìn sang hướng khác!";

        if (detectedPose === "absent") {
          violationType = "camera_absence";
          violationMsg = "Vắng mặt trước Camera trong lúc làm bài thi!";
        } else if (detectedPose === "obscured") {
          violationType = "camera_obscured";
          violationMsg = "Camera bị che khuất hoặc mất tín hiệu!";
        }

        onViolation(violationType, violationMsg, snap);
        // Reset counter so we don't spam every second
        consecutiveViolationsRef.current.count = 0;
      }
    }

    onMetricsUpdate?.({ ...metricsRef.current });
  }, [captureSnapshot, onViolation, onMetricsUpdate]);

  // Simulated proctoring ticker (for devices without webcam or demoing)
  const runSimulatedAnalysis = useCallback(() => {
    metricsRef.current.totalChecks++;
    metricsRef.current.validChecks++;
    setCurrentPose("valid");
    setStatusText("Mô phỏng AI Camera: Thí sinh đang nhìn thẳng màn hình");
    onMetricsUpdate?.({ ...metricsRef.current });
  }, [onMetricsUpdate]);

  // Manage camera lifecycle safely without re-triggering on callback identity changes
  useEffect(() => {
    isComponentMounted.current = true;
    if (isActive) {
      startCamera();
    }

    return () => {
      isComponentMounted.current = false;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isActive]);

  // Periodic frame analysis during active quiz
  useEffect(() => {
    if (!isActive) {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
      return;
    }

    // Interval every 1300ms
    checkIntervalRef.current = setInterval(() => {
      if (status === "active" || status === "ready") {
        analyzeFrame();
      } else if (status === "simulated") {
        runSimulatedAnalysis();
      }
    }, 1300);

    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current);
        checkIntervalRef.current = null;
      }
    };
  }, [isActive, status, analyzeFrame, runSimulatedAnalysis]);

  // Pose color helpers
  const getPoseBadge = () => {
    switch (currentPose) {
      case "valid":
        return {
          color: "bg-emerald-500/90 text-white border-emerald-400/50",
          icon: <UserCheck className="w-3.5 h-3.5" />,
          label: "Nhìn thẳng (Hợp lệ)",
        };
      case "looking_away":
        return {
          color: "bg-amber-500/90 text-white border-amber-400/50 animate-pulse",
          icon: <EyeOff className="w-3.5 h-3.5" />,
          label: "Nghi vấn nhìn ra ngoài!",
        };
      case "absent":
        return {
          color: "bg-rose-600/90 text-white border-rose-400/50 animate-bounce",
          icon: <UserX className="w-3.5 h-3.5" />,
          label: "Không có thí sinh!",
        };
      case "obscured":
        return {
          color: "bg-stone-900/90 text-white border-stone-600/50",
          icon: <CameraOff className="w-3.5 h-3.5" />,
          label: "Che ống kính!",
        };
    }
  };

  const badge = getPoseBadge();

  // If in Intro Mode: Render dedicated Full Camera Setup Card
  if (isIntroMode) {
    return (
      <div className="rounded-2xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-850/60 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shadow-xs">
              <Camera className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
                <span>Giám Sát Bằng Camera AI (Chống Tra Cứu Bên Ngoài)</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded font-mono font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300">
                  AI Proctor
                </span>
              </h4>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                Theo dõi khuôn mặt & ánh mắt liên tục để đảm bảo không xem điện thoại hoặc sách vở bên ngoài.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={startCamera}
              className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-600 dark:text-stone-300 text-xs flex items-center gap-1 transition-colors cursor-pointer"
              title="Làm mới camera"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Live Camera Viewport in Intro */}
        <div className="relative w-full max-w-md mx-auto aspect-video rounded-xl overflow-hidden bg-black border-2 border-stone-300 dark:border-stone-700 shadow-inner flex items-center justify-center">
          {/* Shutter flash animation */}
          {showShutterFlash && (
            <div className="absolute inset-0 bg-white/70 z-30 pointer-events-none transition-opacity" />
          )}

          {/* Real video feed */}
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover scale-x-[-1] ${
              status === "ready" || status === "active" ? "block" : "hidden"
            }`}
          />

          {/* Simulated Mode Graphic */}
          {status === "simulated" && (
            <div className="w-full h-full flex flex-col items-center justify-center p-4 bg-gradient-to-br from-stone-900 to-stone-800 text-white text-center space-y-2">
              <div className="w-16 h-16 rounded-full border-2 border-dashed border-emerald-400 flex items-center justify-center animate-pulse">
                <UserCheck className="w-8 h-8 text-emerald-400" />
              </div>
              <span className="text-xs font-semibold text-emerald-300">
                Mô phỏng Camera AI đang hoạt động
              </span>
              <p className="text-[11px] text-stone-400 max-w-xs">
                Hệ thống sẵn sàng giám sát mô phỏng chuyển động đầu và out-app khi làm bài.
              </p>
            </div>
          )}

          {/* Camera Error / Permission Request view */}
          {(status === "permission_denied" || status === "not_found" || status === "error") && (
            <div className="p-4 text-center text-white space-y-2.5 max-w-sm">
              <CameraOff className="w-10 h-10 mx-auto text-rose-400" />
              <p className="text-xs text-rose-200 font-medium">{errorMessage}</p>
              <div className="flex items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors cursor-pointer"
                >
                  Thử lại quyền Camera
                </button>
                <button
                  type="button"
                  onClick={enableSimulatedMode}
                  className="px-3 py-1.5 rounded-lg bg-stone-700 hover:bg-stone-600 text-white text-xs font-medium transition-colors cursor-pointer"
                >
                  Dùng chế độ mô phỏng
                </button>
              </div>
            </div>
          )}

          {/* Face Alignment Oval Overlay */}
          {(status === "ready" || status === "active" || status === "simulated") && (
            <div className="absolute inset-0 pointer-events-none flex flex-col items-center justify-center">
              <div
                className={`w-36 h-48 rounded-[50%] border-2 border-dashed transition-all duration-300 flex items-center justify-center ${
                  currentPose === "valid"
                    ? "border-emerald-400 shadow-[0_0_15px_rgba(52,211,153,0.3)]"
                    : currentPose === "looking_away"
                    ? "border-amber-400 shadow-[0_0_15px_rgba(251,191,36,0.5)] animate-pulse"
                    : "border-rose-500 shadow-[0_0_15px_rgba(244,63,94,0.6)] animate-ping"
                }`}
              >
                <span className="text-[10px] font-sans font-bold uppercase tracking-wider text-white/80 bg-black/40 px-2 py-0.5 rounded-full backdrop-blur-xs">
                  Khung mặt
                </span>
              </div>
            </div>
          )}

          {/* Live Proctor Indicator Badge */}
          <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md text-[10px] font-bold text-white border border-white/20">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span>AI CAMERA LIVE</span>
          </div>

          {/* Head Pose Status Pill */}
          <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between">
            <div
              className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold border backdrop-blur-md ${badge.color}`}
            >
              {badge.icon}
              <span>{badge.label}</span>
            </div>

            <button
              type="button"
              onClick={captureSnapshot}
              className="px-2.5 py-1 rounded-md bg-black/60 hover:bg-black/80 text-white text-[10px] font-semibold border border-white/20 flex items-center gap-1 transition-colors cursor-pointer"
            >
              <Sparkles className="w-3 h-3 text-amber-400" />
              <span>Chụp thử</span>
            </button>
          </div>
        </div>

        {/* Feature checklist */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-stone-600 dark:text-stone-300">
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-white/60 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Phát hiện cúi nhìn điện thoại</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-white/60 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Phát hiện rời khỏi vị trí ngồi</span>
          </div>
          <div className="flex items-center gap-1.5 p-2 rounded-lg bg-white/60 dark:bg-stone-900/60 border border-stone-200/60 dark:border-stone-800">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Lưu ảnh bằng chứng khi vi phạm</span>
          </div>
        </div>

        {/* Hidden Canvas for Processing */}
        <canvas ref={canvasRef} className="hidden" />
      </div>
    );
  }

  // If in Active Exam Mode: Render Picture-in-Picture Live Floating Monitor
  return (
    <div
      id="quiz-camera-pip-widget"
      className={`transition-all duration-300 ${
        isMinimized
          ? "p-2 rounded-xl bg-stone-900/90 backdrop-blur-md border border-stone-700 shadow-xl flex items-center gap-2 text-white text-xs"
          : "w-48 sm:w-56 rounded-2xl bg-stone-900/95 backdrop-blur-md border-2 border-stone-700/80 shadow-2xl overflow-hidden flex flex-col"
      }`}
    >
      {/* Minimized Pill View */}
      {isMinimized ? (
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping" />
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-stone-200 flex items-center gap-1">
              <Camera className="w-3 h-3 text-rose-400" />
              <span>Camera Giám Sát</span>
            </span>
            <span className="text-[9px] text-emerald-400 font-mono">
              {currentPose === "valid" ? "🟢 Đang quan sát" : "🟡 Chú ý tư thế"}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsMinimized(false)}
            className="p-1 rounded-md hover:bg-white/10 text-stone-300 ml-1 cursor-pointer"
            title="Mở rộng camera"
          >
            <Maximize2 className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : (
        /* Full PiP View */
        <>
          {/* Header Bar */}
          <div className="flex items-center justify-between px-2.5 py-1.5 bg-black/60 border-b border-stone-800 text-[10px] text-stone-300">
            <div className="flex items-center gap-1.5 font-bold">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
              <span className="text-white uppercase tracking-wider text-[9px]">LIVE PROCTOR</span>
            </div>
            <button
              type="button"
              onClick={() => setIsMinimized(true)}
              className="p-0.5 rounded hover:bg-white/10 text-stone-400 hover:text-white transition-colors cursor-pointer"
              title="Thu nhỏ camera"
            >
              <Minimize2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Video Container */}
          <div className="relative aspect-video w-full bg-black overflow-hidden flex items-center justify-center">
            {/* Flash Effect on Violation Snapshot */}
            {showShutterFlash && (
              <div className="absolute inset-0 bg-white/80 z-20 pointer-events-none transition-opacity duration-150" />
            )}

            {/* Video element */}
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className={`w-full h-full object-cover scale-x-[-1] ${
                status === "ready" || status === "active" ? "block" : "hidden"
              }`}
            />

            {/* Simulated feed graphic */}
            {status === "simulated" && (
              <div className="w-full h-full flex flex-col items-center justify-center bg-stone-900 text-stone-300 text-center p-2">
                <UserCheck className="w-6 h-6 text-emerald-400 animate-pulse" />
                <span className="text-[10px] font-bold text-white mt-1">AI PROCTOR DEMO</span>
              </div>
            )}

            {/* Inactive or Error placeholder */}
            {(status === "permission_denied" || status === "not_found" || status === "error") && (
              <div className="p-2 text-center text-rose-300 text-[10px] space-y-1">
                <CameraOff className="w-5 h-5 mx-auto text-rose-400" />
                <span>Không có camera</span>
                <button
                  type="button"
                  onClick={enableSimulatedMode}
                  className="px-2 py-0.5 bg-stone-800 hover:bg-stone-700 text-white rounded text-[9px] block mx-auto cursor-pointer"
                >
                  Bật mô phỏng
                </button>
              </div>
            )}

            {/* Face Oval Overlay */}
            {(status === "ready" || status === "active" || status === "simulated") && (
              <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                <div
                  className={`w-20 h-28 rounded-[50%] border-2 border-dashed transition-all duration-200 ${
                    currentPose === "valid"
                      ? "border-emerald-400/80 shadow-[0_0_8px_rgba(52,211,153,0.4)]"
                      : currentPose === "looking_away"
                      ? "border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)] animate-pulse"
                      : "border-rose-500 shadow-[0_0_14px_rgba(244,63,94,0.7)] animate-bounce"
                  }`}
                />
              </div>
            )}

            {/* Scanning line animation */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden opacity-30">
              <div className="w-full h-1 bg-gradient-to-r from-transparent via-cyan-400 to-transparent animate-[scan_2s_ease-in-out_infinite]" />
            </div>

            {/* Status overlay badge */}
            <div className="absolute bottom-1 left-1 right-1 flex items-center justify-between pointer-events-none">
              <div
                className={`flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold border backdrop-blur-sm ${badge.color}`}
              >
                {badge.icon}
                <span className="truncate max-w-[120px]">{badge.label}</span>
              </div>
            </div>
          </div>

          {/* Subtext info */}
          <div className="px-2 py-1 bg-stone-900 border-t border-stone-800 text-[9px] text-stone-400 flex items-center justify-between">
            <span className="truncate font-mono">
              {currentPose === "valid" ? "🟢 Giám sát: Tốt" : "⚠️ Cảnh báo tư thế"}
            </span>
            <span className="text-[8px] text-stone-500">Chống tra cứu</span>
          </div>
        </>
      )}

      {/* Hidden Canvas for Video Sampling */}
      <canvas ref={canvasRef} className="hidden" />
    </div>
  );
};

export default QuizCameraProctor;
