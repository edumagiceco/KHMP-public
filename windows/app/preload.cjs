const {contextBridge,ipcRenderer}=require('electron')
if(process.isMainFrame)contextBridge.exposeInMainWorld('office',(op,x)=>{
 const reply=ipcRenderer.sendSync('desk',op,x)
 if(reply.error)throw Error(reply.error)
 return reply.result
})
