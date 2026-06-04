import { defineConfig } from 'tsdown'

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    'client/index': 'src/client/index.ts',
  },
  dts: {
    tsgo: true,
  },
  // exports: true,
  // ...config options
})
