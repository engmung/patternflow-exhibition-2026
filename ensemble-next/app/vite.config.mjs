import {defineConfig} from 'vite'
export default defineConfig({base:'./',build:{target:'es2022',assetsInlineLimit:0},server:{port:5190,open:false},preview:{port:4190}})
