export default ({mode})=>({
  build: { rollupOptions: { input: ['index.html','basin.html'] } },
  server: { allowedHosts: ['.e2b.app'] },
  plugins: mode==='basin'?[{name:'basin-entry',configureServer(server){
    server.middlewares.use((req,res,next)=>{
      if(req.url.split('?')[0]==='/') req.url='/basin.html'+req.url.slice(1);
      next();
    });
  }}]:[]
});
