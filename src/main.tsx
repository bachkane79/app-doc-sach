import {
  pruneOversizedLocalStorageCache,
  sanitizeReadPlusStorageOnBoot,
} from './utils/safeStorage.ts';
import React, { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { AuthProvider } from './contexts/AuthContext.tsx';
import { GlobalErrorBoundary } from './components/GlobalErrorBoundary.tsx';
import { installNativeApiBridge } from './utils/nativeApiBridge.ts';
import './index.css';

// Giải phóng ngay các key firestore_* và cache sách/thống kê nặng trong localStorage lúc khởi động
try {
  pruneOversizedLocalStorageCache(false);
  sanitizeReadPlusStorageOnBoot();
} catch (err) {
  console.warn('Không thể dọn dẹp localStorage:', err);
}

// Kích hoạt cầu nối API tự động cho bản đóng gói Desktop (.exe) và Android (.apk)
try {
  installNativeApiBridge();
} catch (err) {
  console.warn('Không thể khởi tạo Native API Bridge:', err);
}

const rootElement = document.getElementById('root');
if (rootElement) {
  const root = createRoot(rootElement);
  root.render(
    <StrictMode>
      <GlobalErrorBoundary>
        <AuthProvider>
          <App />
        </AuthProvider>
      </GlobalErrorBoundary>
    </StrictMode>,
  );
}
