import {createElement} from '../../ui/node_modules/react/index.js'
import {renderToStaticMarkup} from '../../ui/node_modules/react-dom/server.browser.js'
import {ArrowLeft,ArrowUp,Plus,Bot,Library,BookOpen,Printer,Monitor,Folder,ClipboardList,NotebookPen,History,Boxes,Armchair,Coffee,Palette,Sun,CloudRain,Lamp,Play,Pause,Cpu,Leaf,House,Tags,Download,Check,ChevronRight,ChevronLeft,FileText,Activity,RotateCcw,Moon} from '../../ui/node_modules/lucide-react/dist/esm/lucide-react.js'
export const names={
  chat:['会话',Monitor],work:['执行进度',Activity],history:['历史会话',History],memory:['项目记忆',Library],
  notes:['随手记',NotebookPen],files:['相关文件',Folder],output:['成果托盘',Printer],tasks:['任务白板',ClipboardList],
  bot:['Moss',Bot],seat:['休息',Armchair],lounge:['阅读区',BookOpen],window:['窗景',CloudRain],
  light:['照明',Lamp],plants:['绿植',Leaf],coffee:['咖啡时间',Coffee],decor:['房间配色',Palette],cloud:['计算资源',Boxes],model:['模型设置',Cpu]
}
const $=id=>document.querySelector(id)
function el(parent,tag,text,cls){
  const node=document.createElement(tag)
  if(cls)node.className=cls
  if(text!==undefined)node.textContent=text
  parent.append(node)
  return node
}
function button(parent,label,icon,fn,cls='',symbol=false){
  const b=el(parent,'button',undefined,cls)
  b.title=label
  b.setAttribute('aria-label',label)
  if(icon)b.innerHTML=renderToStaticMarkup(createElement(icon))
  if(!symbol)el(b,'span',label)
  b.onclick=fn
  return b
}
const files={'渠道明细.csv':'渠道,订单\n官网,68\n门店,42\n合作,18','复盘提纲.md':'# 周会\n\n渠道变化 · 客户反馈 · 下周计划'}
const results={'销售摘要.md':'# 销售摘要\n\n本周共 128 单，官网占 53.1%。'}
const titles=['整理本周销售数据','设计林间工作室','排查移动端布局']
const chats=titles.map((title,i)=>({title,model:'Moss Local',messages:[['核对这周的销售数据，找出主要渠道。','帮我整理工作区布局。','检查手机端的入口。'][i],['已核对三条渠道，共 128 单。官网占 53.1%，是本周最大的订单来源。','工作区靠窗，左侧整理资料，右侧留给阅读。','竖屏已拆分为三个机位。'][i]]}))
let active=0,note='周一复盘渠道转化率。',chapter=0,doc='',machine=true
const tasks=[['导入渠道明细',2],['核对 128 笔订单',2],['整理复盘资料',1],['生成销售周报',0]]
let dragged
export function ui(api){
  const page=$('#page'),bar=$('#tools'),hud=$('#hud')
  const {go,toggle,settings}=api
  let current=''
  const shortcut=(parent,id,cls='',symbol=false)=>button(parent,...names[id],()=>go(id),cls,symbol)
  $('header').insertAdjacentHTML('afterbegin',renderToStaticMarkup(createElement(Leaf)))
  const back=button($('#backSlot'),'返回工作室',ArrowLeft,()=>go(''))
  back.id='back';back.hidden=true
  const nav=$('nav')
  button(nav,'重置视角',House,()=>api.zone(0),'',true)
  const night=button(nav,'昼夜切换',Sun,()=>toggle('night'),' ',true)
  const rain=button(nav,'雨天',CloudRain,()=>toggle('rain'),'',true)
  const tags=button(nav,'物件标签',Tags,()=>{$('#pins').hidden=!$('#pins').hidden;tags.classList.toggle('active',!$('#pins').hidden)},'active',true)
  for(const key of ['chat','files','output','bot','seat'])shortcut($('footer'),key)
  for(const [x,key,label] of [[-5.9,'memory','资料区'],[0,'chat','主工位'],[5.55,'lounge','阅读区']]){
    const b=button($('#zones'),label,names[key][1],()=>api.zone(x))
    b.dataset.x=x
  }
  const pins=Object.entries({
    chat:[0,3.82,-.43],memory:[-6.27,3.98,-2],output:[-5.75,2.68,1.2],
    tasks:[6.35,4.46,-3],cloud:[6.04,2.74,1.2],notes:[2.12,1.18,3.74],
    files:[-2.56,1.99,.71],work:[-2.38,3.24,-.4],lounge:[5.38,1.84,3.6]
  }).map(([id,xyz])=>[shortcut($('#pins'),id,'pin'),xyz])
  function sync(){
    night.classList.toggle('active',settings.night);rain.classList.toggle('active',settings.rain)
    for(const tab of $('#zones').children)tab.classList.toggle('active',+tab.dataset.x===api.home.zone)
    api.screen(chats[active].title,chats[active].model)
  }
  function hide(key){
    current=key;page.hidden=true;bar.replaceChildren()
    hud.inert=!!key;back.hidden=!key
    document.body.classList.toggle('inside',!!key)
    document.body.dataset.scene=key
    document.body.dataset.ready='false'
    $('#tip').hidden=true
    sync()
  }
  function show(){
    const key=current
    document.body.dataset.ready='true'
    sync()
    if(!key)return
    bar.replaceChildren();page.replaceChildren()
    const action=(name,icon,fn,selected=false)=>button(bar,name,icon,()=>{fn();show()},selected?'active':'')
    const segment=(field,labels,icon)=>labels.forEach((label,i)=>action(label,icon,()=>toggle(field,i),settings[field]===i))
    if(key==='seat'||key==='bot'||key==='coffee'){
      button(bar,settings.rest?'回到工位':'躺下休息',settings.rest?Play:Armchair,()=>go(settings.rest?'bot':'seat'),'primary')
      shortcut(bar,'chat')
      shortcut(bar,'work')
      return
    }
    if(key==='window'){
      action(settings.night?'白天':'夜晚',settings.night?Sun:Moon,()=>toggle('night'))
      action('雨天',CloudRain,()=>toggle('rain'),settings.rain)
      return
    }
    if(key==='light')return segment('lamp',['熄灯','柔和','明亮'],Lamp)
    if(key==='plants')return segment('plant',['苔绿','银叶','秋枫'],Leaf)
    if(key==='decor')return segment('decor',['松林','青苔','桉树'],Palette)
    page.hidden=false
    page.dataset.view=key
    const area=el(page,'div')
    const title=(text,sub)=>{
      el(area,'small',sub)
      el(area,'h1',text)
    }
    const tabs=()=>el(area,'div',undefined,'tabs')
    const chat=chats[active]
    function report(){
      results['销售周报.md']=results['销售摘要.md'].replace('摘要','周报')+'\n\n'+files['渠道明细.csv']+'\n\n## 下周安排\n'+note
      tasks[2][1]=tasks[3][1]=2
      doc='销售周报.md'
      api.print()
      go('output')
    }
    if(key==='chat'){
      const head=el(area,'div',undefined,'row spread')
      el(head,'h2',chat.title)
      button(head,chat.model,Cpu,()=>go('model'))
      const thread=el(area,'div',undefined,'stack thread')
      chat.messages.forEach((text,i)=>{
        const message=el(thread,'div',undefined,i%2?'assistant':'user')
        el(message,'small',i%2?'Moss':'我')
        el(message,'p',text)
      })
      if(!chat.messages.length)el(thread,'h2','今天想一起完成什么？')
      const tools=tabs()
      shortcut(tools,'history');shortcut(tools,'files')
      button(tools,'生成销售周报',Printer,report)
      const form=el(area,'form',undefined,'row')
      const input=el(form,'input')
      input.placeholder='给 Moss 发消息';input.required=true
      button(form,'发送',ArrowUp,null,'primary',true)
      form.onsubmit=e=>{
        e.preventDefault()
        const value=input.value.trim()
        if(!value)return
        if(!chat.messages.length)chat.title=value.slice(0,16)
        chat.messages.push(value,/销售|渠道|订单/.test(value)?'官网 68 单，门店 42 单，合作渠道 18 单，共 128 单。':'模拟回复 · 已记入本次会话。')
        show()
        page.querySelector('input').focus()
      }
      thread.scrollTop=thread.scrollHeight
    }
    if(key==='history'){
      title('历史会话','ARCHIVE  /  '+chats.length)
      button(area,'新建会话',Plus,()=>{chats.unshift({title:'新会话',model:chat.model,messages:[]});active=0;go('chat')},'primary')
      const list=el(area,'div',undefined,'stack archive')
      chats.forEach(({title},i)=>button(list,title,Monitor,()=>{active=i;go('chat')}))
    }
    if(key==='model'||key==='cloud'){
      title(names[key][0],key==='cloud'?'COMPUTE  /  DEMO':'MOSS  /  '+chat.title)
      if(key==='model'){
        for(const name of ['Moss Local','GPT-5','Claude Sonnet'])button(tabs(),name,chat.model===name?Check:Cpu,()=>{chat.model=name;go('chat')},chat.model===name?'active':'')
        el(area,'p','模拟上下文用量　12,840 / 128,000')
      }else{
        el(area,'h2','上海  ·  Linux   '+(machine?'在线':'休眠'))
        el(area,'p','4 vCPU　　8 GB RAM　　80 GB SSD')
        const meters=el(area,'div',undefined,'meters')
        for(const [label,n] of [['CPU',38],['内存',64],['磁盘',23]]){
          el(meters,'span',label)
          const meter=el(meters,'progress');meter.max=100;meter.value=machine?n:0
          el(meters,'span',meter.value+'%')
        }
        const controls=tabs()
        button(controls,machine?'暂停模拟主机':'启动模拟主机',machine?Pause:Play,()=>{machine=!machine;show()})
        shortcut(controls,'model')
      }
    }
    if(key==='work'){
      title('整理复盘资料','MOSS  /  '+(settings.rest?'休息中':settings.running?'工作中':'已暂停'))
      el(area,'p','✓　读取渠道明细.csv\n\n✓　核对 128 笔订单\n\n'+(results['销售周报.md']?'✓　已交付销售周报':'○　等待生成周报'))
      const controls=tabs()
      if(settings.rest)button(controls,'回到工位',Play,()=>go('bot'))
      else button(controls,settings.running?'暂停整理':'继续整理',settings.running?Pause:Play,()=>{toggle('running');show()})
      shortcut(controls,'tasks');shortcut(controls,'chat')
    }
    if(key==='tasks'){
      title('销售复盘','BOARD  /  '+tasks.filter(t=>t[1]===2).length+' 项完成')
      const board=el(area,'div',undefined,'board')
      ;['待处理','进行中','已完成'].forEach((label,i)=>{
        const column=el(board,'div')
        column.ondragover=e=>e.preventDefault()
        column.ondrop=e=>{e.preventDefault();if(dragged){dragged[1]=i;dragged=null;show()}}
        el(column,'h3',label)
        for(const task of tasks.filter(t=>t[1]===i)){
          const card=el(column,'div',undefined,'task')
          card.draggable=true
          card.ondragstart=()=>{dragged=task}
          card.ondragend=()=>{dragged=null}
          el(card,'p',task[0])
          if(i)button(card,'移至'+['待处理','进行中'][i-1],ChevronLeft,()=>{task[1]--;show()},'',true)
          if(i<2)button(card,'移至'+['进行中','已完成'][i],ChevronRight,()=>{task[1]++;show()},'',true)
        }
      })
      button(area,'生成销售周报',Printer,report,'primary')
    }
    if(key==='notes'||key==='memory'||key==='lounge'||key==='output'||key==='files'){
      const book=key==='memory'||key==='lounge'
      const data=key==='files'?files:results
      title(names[key][0],book?'MOSS LIBRARY':'销售复盘')
      if(book){
        const chapters=key==='memory'?[
          ['统计口径','以已支付订单为准，剔除取消订单。\n\n每周一核对官网、门店、合作三个渠道。'],
          ['交付约定','先汇总渠道订单，记录各渠道占比，再把复盘安排放在报告末尾。'],
          ['复盘笔记',note]
        ]:[['随手记',note],...Object.entries(results)]
        chapter=Math.min(chapter,chapters.length-1)
        const spread=el(area,'div',undefined,'book paper')
        const index=el(spread,'div',undefined,'stack')
        el(index,'small','目录')
        chapters.forEach(([name],i)=>button(index,name,BookOpen,()=>{chapter=i;show()},i===chapter?'active':''))
        const content=el(spread,'div')
        el(content,'h2',chapters[chapter][0])
        el(content,'p',chapters[chapter][1])
        const controls=tabs()
        button(controls,'上一页',ChevronLeft,()=>{chapter=(chapter+chapters.length-1)%chapters.length;show()})
        el(controls,'span',(chapter+1)+' / '+chapters.length)
        button(controls,'下一页',ChevronRight,()=>{chapter=(chapter+1)%chapters.length;show()})
        shortcut(controls,'notes')
      }else if(key==='notes'){
        const paper=el(area,'div',undefined,'paper')
        el(paper,'small','周会备忘')
        const field=el(paper,'textarea')
        field.value=note;field.oninput=()=>{note=field.value}
        shortcut(tabs(),'memory')
      }else{
        if(!Object.hasOwn(data,doc))doc=Object.keys(data)[0]
        const strip=tabs()
        for(const name in data)button(strip,name,FileText,()=>{doc=name;show()},doc===name?'active':'')
        const sheet=el(area,'div',undefined,'paper')
        if(doc.endsWith('.csv')){
          const table=el(sheet,'table')
          for(const line of data[doc].split('\n')){
            const row=el(table,'tr')
            for(const cell of line.split(','))el(row,'td',cell)
          }
        }else el(sheet,'p',data[doc])
        button(sheet,'下载 '+doc,Download,()=>{
          const link=document.createElement('a')
          link.href='data:text/plain;charset=utf-8,'+encodeURIComponent(data[doc]);link.download=doc;link.click()
        })
        shortcut(tabs(),'chat')
      }
    }
  }
  hide('')
  return {hide,show,pins,sync}
}
