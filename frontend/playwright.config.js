import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir:'./tests',workers:1,timeout:90000,
  use:{baseURL:'http://127.0.0.1:4175',...(process.env.KISSA_BROWSER_CHANNEL?{channel:process.env.KISSA_BROWSER_CHANNEL}:{})},
  webServer:{command:'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 4175 --strictPort',url:'http://127.0.0.1:4175',reuseExistingServer:process.env.KISSA_REUSE_SERVER==='1'},
});
