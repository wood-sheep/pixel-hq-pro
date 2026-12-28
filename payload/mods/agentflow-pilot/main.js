import { View, div } from 'gpui-kit';
import { v_flex, h_flex, Input, InputState, Textarea, TextareaState, ScrollHandle } from 'gpui-base';
import { checking, exec, home, theme, terminals, panes, openOverlay, closeOverlay, run, nextCommand, window, settings, props as hostProps } from 'herdr';

// local patch: home-relative paths (was this machine's absolute paths), so the mod
// travels with a theme package; the project is expected at ~/Documents/code/工作流/agentflow-mvp.
const python="/opt/homebrew/opt/python@3.14/bin/python3.14", consolePath=home()+"/Documents/code/工作流/agentflow-mvp/console.py", toolPath=home()+"/.local/bin:"+home()+"/.nvm/versions/node/v22.22.0/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin";
// local patch: python 3.14 may not be installed elsewhere; fall back to any python3.
const pythons=[python,"/opt/homebrew/bin/python3","/usr/local/bin/python3","/usr/bin/python3","python3"];
const NAME='agentflow-pilot';
const LABEL={planner:'规划',worker:'执行',verify:'程序验收',reviewer:'审查'};
const HARNESS={pi:'Pi',qwen:'Qwen Code',mcode:'MiniMax Code',program:'内置程序'};
const MODES={active:'运行中',queued:'已排队',blocked:'待处理',done:'已完成',cancelled:'已取消',legacy:'旧版演练'};
const rework=['等待人工确认','验收失败','审查建议返工'];
const unresolved=['等待主线答复','执行轮次已达上限','无进展 · 需要人工处理'];
const nav=[['overview','总览'],['tasks','全部任务'],['sessions','历史会话'],['issues','待我处理'],['roles','角色配置'],['capacity','执行代理上限']];
const liveRun=r=>['active','queued'].includes(r.mode);
const match=(q,...text)=>text.some(value=>String(value??'').toLowerCase().includes(q.trim().toLowerCase()));
const name=(p,r)=>p.harness==='program' ? (r==='reviewer'?'人工确认':'直传需求') : HARNESS[p.harness]||'未记录';
const model=p=>p.route==='cloud'?'云端':'本机';
const profile=(p,r)=>p.harness==='program'||!p.model ? name(p,r) : `${name(p,r)} · ${p.model} · ${model(p)}`;
const type=r=>r.kind==='direct'?'主会话直做':r.kind==='patch'?'Git 补丁':r.kind==='document'?'文稿':'CSV 小修';
const nodeState={waiting:['等待派工',''],running:['工单在途','live'],uncertain:['结束未确认','wait'],failed:['未通过','wait'],passed:['已验证','done']};
const date=s=>s?new Date(s*1000):null;
const clock=s=>{const d=date(s),pad=n=>String(n).padStart(2,'0');return d?`${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`:'未记录时间';};
const day=s=>{const d=date(s);if(!d)return '日期未记录';const now=new Date(),prev=new Date();prev.setDate(now.getDate()-1);
  return d.toDateString()===now.toDateString()?'今天':d.toDateString()===prev.toDateString()?'昨天':d.toLocaleDateString('zh-CN');};
const duration=s=>{const elapsed=Math.max(0,Math.floor(s));return elapsed>=60?`${Math.floor(elapsed/60)} 分 ${elapsed%60} 秒`:`${elapsed} 秒`;};
const txt=(value,color,size=15)=>div().min_w(0).whitespace_normal().text_size(size).text_color(color).child(String(value??''));
const heading=(v,t,size=18)=>txt(v,t.foreground,size).font_semibold();
const line=t=>div().h(1).w_full().bg(t.border);
const card=t=>v_flex().flex_none().min_w(0).p(16).gap(10).bg(t.surface).border(1).border_color(t.border).rounded(10);
const row=()=>h_flex().min_w(0).items_center().gap(8).flex_wrap();
const fill=()=>div().flex_1();
const field=(el,t)=>el.w_full().px(10).py(7).bg(t.canvas).rounded(7).border(1).border_color(t.input||t.border).text_size(15);
const color=(t,tone)=>({live:t.accent,wait:t.blocked,done:t.done}[tone]||t.muted);
function button(id,label,fn,style='plain') {
  const t=theme(), primary=style==='primary',selected=style==='selected';
  const b=div().id(id).px(11).py(8).rounded(7).text_size(14).whitespace_normal()
    .bg(primary?t.solid:selected?t.selected:t.raised).text_color(primary?t.solid_foreground:selected?t.accent:t.foreground).child(label);
  return fn?b.cursor_pointer().hover(s=>s.bg(primary?t.accent:t.hover)).on_click(fn):b.opacity(0.55);
}
const badge=(t,text,tone)=>div().flex_none().px(8).py(3).rounded(6).bg(t.raised).text_size(13).text_color(color(t,tone)).child(`● ${text}`);
const status=r=>[r.issue?.kind==='人工接管'?'已暂停':MODES[r.mode]||r.status,
  liveRun(r)?'live':r.mode==='blocked'||r.mode==='legacy'?'wait':r.mode==='done'?'done':''];
const empty=(t,text)=>card(t).child(txt(text,t.muted));

export default class AgentFlow extends View {
  init(_props,cx) {
    const p=hostProps()||_props||{};
    this.page=p.page||'overview';this.runId=p.run;this.role=p.role;
    this.tab=(p.tab==='graph'?'tree':p.tab)||'tree';this.overlay=p.overlay;this.isTab=p.workbenchTab===true;this.width=0;this.kind='document';
    this.data={rows:[],sessions:[],detail:null,unreadable:[]};
    this.selectedNode='route';this.nodeAttempt=null;
    this.search=InputState.new({placeholder:'搜索任务名、需求或任务 ID'});
    this.sessionSearch=InputState.new({placeholder:'搜索任务、模型或已记录的会话正文'});
    this.title=InputState.new({placeholder:'可选 · 默认取需求第一行'});
    this.goal=TextareaState.new({rows:4,placeholder:'写清要交付什么、必须满足什么，以及不要做什么'});
    this.criteria=TextareaState.new({rows:2,placeholder:'可选 · 每行一项，区分大小写'});
    this.feedback=TextareaState.new({rows:3,placeholder:'例如：分别写清开馆和闭馆时间'});
    this.scroll=ScrollHandle.new();this.filter='all';this.harnessFilter='all';this.limit=24;
    this.expanded=new Set();
    this.search.on('change',(_,c)=>{this.limit=24;c.notify();});
    this.feedback.on('change',(_,c)=>c.notify());
    this.sessionSearch.on('change',(_,c)=>{this.limit=24;this.load(c);c.notify();});
    for (const input of [this.title,this.goal,this.criteria]) input.on('change',(_,c)=>{this.cloudOK=false;c.notify();});
    if (checking()) return;
    this.load(cx);
    if(['new','roles','capacity'].includes(this.page)) this.loadSettings(cx);
    cx.timer.every(1800,c=>{if (window()?.visible) this.load(c);});
    cx.spawn(async c=>{for (;;) {
      const cmd=await nextCommand();
      if (nav.some(([key])=>key===cmd)) this.go(c,cmd);
      else if (cmd==='new') this.newTask(c);
      else if (cmd==='entry') this.go(c,'entry');
      else if (cmd==='capacity') this.go(c,'capacity');
      else if (cmd==='workspace') this.openTab();
      else {
        const target=/^task\.([a-f0-9]{8})(?:\.(activity|timeline|artifact|request|process|collab|graph|tree))?$/.exec(cmd);
        if(target)this.openTask(c,target[1],target[2]);
        const session=/^session\.([a-f0-9]{8})\.(planner|worker|reviewer|job-[1-6])$/.exec(cmd);
        if(session)this.openSession(c,session[1],session[2]);
        const node=/^node\.([a-f0-9]{8})\.(root|route|direct|planner|worker|verify|reviewer|job-[1-6])$/.exec(cmd);
        if(node)this.selectNode(c,node[1],node[2]);
      }
    }});
  }
  close() {for (const input of [this.search,this.sessionSearch,this.title,this.goal,this.criteria,this.feedback]) input.release();this.scroll.release();}
  async call(command,args={},timeout=12000) {
    let r=null;
    for(const py of (this.py||pythons)) {
      r=await exec('/usr/bin/env',['PATH='+toolPath,py,consolePath,command,JSON.stringify(args)],{timeout});
      if(r.code===0) { this.py=py; break; }
      if(!/ENOENT|no such file|not found/i.test(r.stderr||'')) break;
    }
    if(r.code!==0) throw new Error(r.stderr.trim()||`AgentFlow exit ${r.code}`);
    return JSON.parse(r.stdout);
  }
  load(cx) {
    if(this.loading) {this.reload=true;return;}
    const id=this.runId,q=this.page==='sessions'?this.sessionSearch.value().trim():'';
    this.loading=true;
    cx.spawn(async c=>{
      try {
        const next=await this.call('board',{run:id,query:q});
        if(id===this.runId && q===(this.page==='sessions'?this.sessionSearch.value().trim():'')) {
          this.data=next;this.loaded=true;this.readError='';
          if(this.confirm && this.confirm.version!==this.detail?.version) {this.confirm=null;this.message='任务状态已更新，请核对后再操作。';}
        }
      } catch(e){this.readError=e.message||String(e);}
      finally {this.loading=false;c.notify();if(this.reload){this.reload=false;this.load(c);}}
    });
  }
  loadSettings(cx) {
    if(this.readingSettings)return;
    this.readingSettings=true;
    cx.spawn(async c=>{
      try {const s=await this.call('settings');this.choices=s.choices;this.defaults=s.roles;this.policyDefaults=s.executionPolicy;this.executionPolicy={...s.executionPolicy};
        this.selection={...s.roles};this.frame={};this.picker=null;this.cloudOK=false;this.settingsError='';}
      catch(e){this.settingsError=e.message||String(e);}
      finally {this.readingSettings=false;c.notify();}
    });
  }
  mutate(cx,cmd,payload,success) {
    if(this.busy)return;
    this.busy=true;this.error='';cx.notify();
    cx.spawn(async c=>{
      try {success?.(await this.call(cmd,payload,75000),c);}
      catch(e){this.error=e.message||String(e);this.scroll.scroll_to_item(0);}
      finally {this.busy=false;this.load(c);c.notify();}
    });
  }
  get detail(){return this.data.detail?.run===this.runId?this.data.detail:null;}
  go(cx,page,id,tab='activity',role=null) {
    if(this.busy)return;
    const changed=page!==this.page||id!==this.runId||tab!==this.tab||role!==this.role;
    if(id!==this.runId){this.feedback.set_value('');this.selectedNode='route';this.nodeAttempt=null;}
    if(page!==this.page) {this.search.blur();this.sessionSearch.blur();this.title.blur();this.goal.blur();this.criteria.blur();this.feedback.blur();}
    this.page=page;this.runId=id;this.tab=tab;this.role=role;this.confirm=null;this.error='';this.message='';
    if(!['new','roles','capacity'].includes(page))this.settingsError='';
    if(changed){this.limit=24;this.expanded.clear();this.scroll.scroll_to_item(0);}
    if(nav.some(([k])=>k===page)){this.filter='all';this.harnessFilter='all';}
    if(page==='roles'||page==='capacity')this.loadSettings(cx);
    this.load(cx);cx.notify();
  }
  newTask(cx,from=null) {
    if(this.busy)return;
    this.returnTo={page:this.page,id:this.runId,tab:this.tab,role:this.role};
    this.go(cx,'new');this.kind=from?.kind||'document';this.title.set_value(from?.title||'');
    this.goal.set_value(from?.requirement||'');this.criteria.set_value(from?.criteria||'');
    this.selection=null;this.choices=null;this.loadSettings(cx);
  }
  openTask(cx,id,tab='tree'){this.go(cx,'detail',id,tab==='graph'?'tree':tab);}
  selectNode(cx,id,node){
    if(this.busy)return;
    if(this.page!=='detail'||this.runId!==id||this.tab!=='tree')this.openTask(cx,id,'tree');
    this.selectedNode=node;this.nodeAttempt=null;this.expanded.clear();cx.notify();
  }
  openSession(cx,id,r){this.go(cx,'session',id,'activity',r);}
  closePanel(){if(this.overlay)closeOverlay(this.overlay);else run('mod.open',{name:NAME});}
  openTab(){
    if(this.busy||this.page==='new')return;
    if(this.isTab){this.message='工作台已在此标签页。';return;}
    const existing=panes().find(p=>p.mod===NAME);
    if(existing) run('tab.select',{id:existing.tab});
    else run('tab.new',{name:'AgentFlow',mod:NAME,props:{workbenchTab:true,page:['detail','session'].includes(this.page)?this.page:'overview',run:this.runId,tab:this.tab,role:this.role}});
    this.closePanel();
  }
  terminal(a,terms) {
    const i=a.identity;
    if(!i.session)return null;
    return terms.find(p=>(i.terminal?p.address===i.terminal:p.name===i.name) && p.labels?.['agentflow.session']===i.session &&
      (a.profile.harness==='pi'?p.labels?.['herdr-chat.chat']===(i.chat||i.chat_id):
        p.labels?.['agentflow.channel']===(i.chat||i.chat_id)&&p.labels?.['agentflow.harness']===a.profile.harness));
  }
  sessionStatus(a,terms) {
    const terminal=this.terminal(a,terms);
    if(!terminal)return a.identity.terminal||a.lastStatus?['已离线','']:['未启动',''];
    if(terminal.state!=='live')return ['已退出',''];
    const status=terminal.status?.state||terminal.status;
    if(status==='blocked')return ['会话等待','wait'];
    if(status==='working'||a.lastStatus==='运行中'&&status!=='idle'&&status!=='done')return ['运行中','live'];
    if(a.pending)return ['待确认','wait'];
    if(a.lastStatus==='回件失败')return ['轮次失败','wait'];
    return a.lastStatus||a.identity.terminal?['空闲','done']:['启动中','live'];
  }
  origin(a,t) {
    const terminal=this.terminal(a,terminals());
    if(!terminal||terminal.state!=='live')return txt('原会话当前不可打开，仍可阅读已记录内容。',t.muted,13);
    return button('origin-'+a.role,a.profile.harness==='pi'?'打开 Pi 原会话 ↗':'查看原 ACP 终端 ↗',()=>{
      const active=this.terminal(a,terminals());
      if(active?.state!=='live')return;
      if(a.profile.harness==='pi')openOverlay({mod:'chat',kind:'dialog',width:0.84,height:0.85,
        props:{chat:a.identity.chat||a.identity.chat_id,peek:active.address,provider:'pi'}});
      else run('terminal.peek',{terminal:active.address});
    });
  }
  header(t) {
    const bar=row().px(16).py(10).bg(t.chrome).child(heading('▦  AgentFlow',t,18)).child(fill());
    if(!this.isTab)bar.child(button('tab','作为工作台标签页打开',!this.busy&&this.page!=='new'?()=>this.openTab():null));
    bar.child(button('reload',this.loading?'读取中…':'刷新',(_,c)=>{if(this.page==='capacity'||['new','roles'].includes(this.page)&&(!this.choices||this.settingsError))this.loadSettings(c);this.load(c);}));
    if(!this.isTab)bar.child(button('close','关闭',this.busy?null:()=>this.closePanel()));
    return bar;
  }
  navigation(t,wide) {
    const side=wide?v_flex().w(196).flex_none().gap(8).p(12).bg(t.chrome).overflow_y_scrollbar():row().px(12).py(8).bg(t.chrome);
    side.child(button('new-task','＋ 新建任务',this.busy?null:(_,c)=>this.newTask(c),'primary'));
    const count=this.data.rows.filter(x=>x.mode==='blocked').length;
    const current=this.page==='detail'?'tasks':this.page==='session'?'sessions':this.page;
    for(const [key,label] of nav)side.child(button('nav-'+key,label+(key==='issues'&&count?`  ${count}`:''),(_,c)=>this.go(c,key),current===key?'selected':'plain'));
    if(wide) for(const [label,rows] of [['正在运行',this.data.rows.filter(liveRun)],['待我处理',this.data.rows.filter(x=>x.mode==='blocked')]]) {
      if(!rows.length)continue;
      side.child(line(t)).child(txt(`${label} · ${rows.length}`,t.muted,13));
      for(const x of rows.slice(0,4))side.child(button('pin-'+x.run,x.title.length>23?x.title.slice(0,23)+'…':x.title,(_,c)=>this.openTask(c,x.run),x.run===this.runId?'selected':'plain'));
    }
    if(wide)side.child(fill());
    return side.child(button('entry','在 Herdr 中打开',(_,c)=>this.go(c,'entry')));
  }
  titlebar(t,label,summary,action) {
    const title=v_flex().min_w(0).flex_1().gap(4).child(heading(label,t,26));
    if(summary)title.child(txt(summary,t.muted,14));
    return row().pb(4).child(title).when(!!action,el=>el.child(action));
  }
  taskRow(t,x) {
    const line1=row().child(heading(x.title,t,16)).child(badge(t,...status(x)));
    return v_flex().id('task-'+x.run).min_w(0).gap(5).px(14).py(11).rounded(7).cursor_pointer().hover(s=>s.bg(t.hover))
      .on_click((_,c)=>this.openTask(c,x.run)).child(line1)
      .child(txt([type(x),x.issue?`${LABEL[x.step]||'任务'} · ${x.issue.kind}`:liveRun(x)?x.status:`第 ${x.round} 轮`,x.updated?`${day(x.updated)} ${clock(x.updated)}`:'时间未记录'].join('  ·  '),t.muted,13));
  }
  group(t,label,rows,render=this.taskRow.bind(this)) {
    const box=card(t).p(5).gap(1);
    for(const r of rows)box.child(render(t,r));
    return v_flex().flex_none().gap(6).child(heading(label,t,15)).child(rows.length?box:empty(t,'暂无任务'));
  }
  overview(t) {
    const {rows}=this.data;
    const active=rows.filter(liveRun), waiting=rows.filter(x=>x.mode==='blocked'), done=rows.filter(x=>x.mode==='done');
    const counts=row();
    for(const [label,list,filter,page] of [['正在运行',active,'running','tasks'],['待我处理',waiting,'all','issues'],['已完成',done,'done','tasks']]) {
      counts.child(card(t).id('count-'+filter).flex_1().min_w(120).cursor_pointer().hover(s=>s.bg(t.hover))
        .on_click((_,c)=>{this.go(c,page);this.filter=filter;c.notify();}).child(heading(list.length,t,26)).child(txt(`${label}  →`,t.muted,14)));
    }
    return [this.titlebar(t,'任务总览','先看正在进行的工作，以及需要你决定的事。'),counts,
      this.group(t,'正在运行',active),this.group(t,'待我处理',waiting),this.group(t,'最近完成',done.slice(0,4))];
  }
  filters(prefix,items,value,set) {return row().children(items.map(([key,label])=>button(prefix+key,label,(_,c)=>{set(key);this.limit=24;c.notify();},key===value?'selected':'plain')));}
  byDay(t,list,getAt,renderer){
    const groups=new Map();
    for(const x of list.slice(0,this.limit)){const k=day(getAt(x));if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x);}
    const parts=[...groups].map(([label,rows])=>this.group(t,label,rows,renderer));
    if(list.length>this.limit)parts.push(button('show-more',`多看 24 条 · 共 ${list.length} 条`,(_,c)=>{this.limit+=24;c.notify();}));
    return parts;
  }
  list(t) {
    const list=this.data.rows.filter(x=>(this.filter==='all'||this.filter===x.mode||this.filter==='running'&&liveRun(x)) &&
      match(this.search.value(),x.title,x.requirement,x.run));
    return [this.titlebar(t,'全部任务','按最后更新时间排序。旧版演练也保留在这里。'),field(Input.new(this.search),t),
      this.filters('task-filter-',[['all','全部'],['running','运行中'],['blocked','待处理'],['done','已完成'],['cancelled','已取消'],['legacy','旧版']],this.filter,k=>{this.filter=k;}),
      ...(list.length?this.byDay(t,list,x=>x.updated):[empty(t,'没有符合条件的任务。')])];
  }
  sessions(t) {
    const terms=terminals();
    const list=this.data.sessions.map(s=>({...s,display:this.sessionStatus(s,terms)})).filter(s=>
      (this.harnessFilter==='all'||s.profile.harness===this.harnessFilter) && (this.filter==='all'||
       this.filter==='offline'&&['已离线','已退出'].includes(s.display[0]) || this.filter===s.display[0]));
    return [this.titlebar(t,'历史会话','从任务找回派工和回复。原会话空闲不代表任务仍在执行。'),field(Input.new(this.sessionSearch),t),
      this.filters('harness-filter-',[['all','全部框架'],...Object.entries(HARNESS).filter(([k])=>k!=='program')],this.harnessFilter,k=>{this.harnessFilter=k;}),
      this.filters('session-filter-',[['all','所有状态'],['运行中','运行中'],['空闲','空闲'],['待确认','待确认'],['会话等待','会话等待'],['轮次失败','轮次失败'],['offline','离线 / 退出']],this.filter,k=>{this.filter=k;}),
      ...(list.length?this.byDay(t,list,s=>s.at,(t,s)=>v_flex().id(`session-${s.run}-${s.role}`).px(14).py(11).gap(5).rounded(7)
        .cursor_pointer().hover(v=>v.bg(t.hover)).on_click((_,c)=>this.openSession(c,s.run,s.role))
        .child(row().child(heading(`${s.title} · ${s.label||LABEL[s.role]}`,t,16)).child(badge(t,...s.display)))
        .child(txt(`${profile(s.profile,s.role)}  ·  ${s.turns} 张工单  ·  ${clock(s.at)}`,t.muted,13))
        .when(!!s.excerpt,v=>v.child(txt(s.excerpt,t.foreground,14)))):[empty(t,'没有符合条件的会话。')])];
  }
  issues(t) {
    const waiting=this.data.rows.filter(x=>x.mode==='blocked');
    return [this.titlebar(t,'待我处理','只列需要选择下一步的任务；正常运行的任务不在这里。'),
      ...(waiting.length?waiting.map(x=>card(t).child(row().child(heading(x.title,t)).child(badge(t,...status(x))))
        .child(txt(`${LABEL[x.step]||'任务'} · ${clock(x.issue?.at)}`,t.muted,13)).child(txt(x.issue?.detail,t.foreground))
        .child(row().child(button('issue-'+x.run,'查看证据并处理 →',(_,c)=>this.openTask(c,x.run,'process'),'primary'))
          .child(button('history-'+x.run,'回看时间线',(_,c)=>this.openTask(c,x.run,'timeline'))))):[empty(t,'当前没有待处理任务。')])];
  }
  rolesForm(t,creating) {
    if(this.settingsError)return empty(t,this.settingsError+'。请点刷新。');
    if(!this.choices||!this.selection||this.readingSettings)return empty(t,'正在读取模型目录…');
    const box=v_flex().flex_none().gap(9);
    for(const r of ['planner','worker','reviewer']) {
      const eligible=Object.entries(this.choices).filter(([k,p])=>p.harness==='program'?
        (r==='planner'&&k==='direct'||r==='reviewer'&&k==='checks') : r!=='worker'||p.route==='local');
      const keys=[...new Set(eligible.map(([,p])=>p.harness))];
      const current=this.choices[this.selection[r]],active=this.frame[r]||current?.harness||keys[0];
      const frame=row();
      for(const k of keys)frame.child(button(`pick-${r}-${k}`,k==='program'?name({harness:k},r):HARNESS[k],(_,c)=>{
        if(this.busy)return;
        this.frame[r]=k;if(current?.harness!==k){this.selection[r]=eligible.find(([,p])=>p.harness===k&&k==='program')?.[0];this.cloudOK=false;}
        c.notify();},k===active?'selected':'plain'));
      const choices=row();
      for(const [k,p] of eligible.filter(([,p])=>p.harness===active&&active!=='program'))
        choices.child(button(`model-${r}-${k}`,`${p.model} · ${model(p)}`,(_,c)=>{if(this.busy)return;this.selection[r]=k;this.cloudOK=false;c.notify();},this.selection[r]===k?'selected':'plain'));
      const expanded=!creating||this.picker===r;
      box.child(card(t).p(12).child(row().child(heading(LABEL[r],t,16)).child(txt(current?profile(current,r):'请选择框架和模型',t.muted,14)).child(fill())
        .when(creating,b=>b.child(button('pick-role-'+r,expanded?'收起':'更改',(_,c)=>{if(!this.busy){this.picker=expanded?null:r;c.notify();}}))))
        .when(expanded,b=>b.child(frame).child(choices))
        .when(r==='worker',b=>b.child(txt('只用已驻留的本机模型，不回退云端。',t.muted,13))));
    }
    if(!creating)box.child(row().child(button('save','保存为新任务默认配置',this.ready()&&!this.busy?(_,c)=>this.mutate(c,'configure',
      {roles:this.selection,defaults:this.defaults},(r,c)=>{this.defaults=r;this.message='默认配置已保存。';c.notify();}):null,'primary')));
    return box;
  }
  ready(){return !!this.selection&&['planner','worker','reviewer'].every(r=>this.choices?.[this.selection[r]]);}
  editor(t){
    const cloud=r=>this.choices?.[this.selection?.[r]]?.route==='cloud';
    const sends=cloud('planner')||cloud('reviewer');
    const create=(_,c)=>this.mutate(c,'start',{kind:this.kind,title:this.title.value(),text:this.goal.value(),criteria:this.criteria.value(),
      roles:this.selection,defaults:this.defaults,cloudOK:!!this.cloudOK},(v,c)=>{this.busy=false;this.openTask(c,v.run);});
    const back=(_,c)=>{const r=this.returnTo||{page:'overview'};this.go(c,r.page,r.id,r.tab,r.role);};
    const form=card(t).child(txt('任务名（可选）',t.foreground)).child(field(Input.new(this.title),t))
      .child(txt('任务类型',t.foreground)).child(this.filters('kind-',[['document','文稿'],['csv','CSV 小修试点']],this.kind,k=>{if(!this.busy){this.kind=k;this.cloudOK=false;}}))
      .child(txt(this.kind==='csv'?'只修改内置 CSV 样例，不接入业务仓库。':'输出独立 Markdown 文件；格式检查不替代审查。',t.muted,13))
      .child(txt('要交付什么？',t.foreground)).child(field(Textarea.new(this.goal),t)).child(txt('必含文字（可选，每行一项）',t.foreground)).child(field(Textarea.new(this.criteria),t));
    return [this.titlebar(t,'新建任务','本次分工不会修改默认角色。提交后立即进入真实流水线。',button('back-new','返回',back)),form,
      heading('本次由谁处理',t),this.rolesForm(t,true),
      card(t).child(heading('发送范围',t,16)).child(txt(sends?[cloud('planner')?'云端规划：发送需求和验收条件。':'',
        cloud('reviewer')?'云端审查：发送需求、已验收工件和程序检查摘要；返工后会复审。':''].filter(Boolean).join('\n'):'所选角色不发送到云端。',t.foreground))
        .when(sends,b=>b.child(button('consent',this.cloudOK?'✓ 已确认本次云端发送':'确认本次云端发送范围',(_,c)=>{if(!this.busy){this.cloudOK=!this.cloudOK;c.notify();}},this.cloudOK?'selected':'plain'))),
      row().child(button('submit',this.busy?'正在提交…':'创建并开始 →',this.ready()&&this.goal.value().trim()&&(!sends||this.cloudOK)&&!this.busy?create:null,'primary'))];
  }
  gotoStage(c,s,role) { this.selectNode(c,s.run,role); }
  participants(t,s) {
    const terms=terminals();
    const actors=s.actors.map(a=>({a,state:a.profile.harness==='program'?['内置','']:this.sessionStatus(a,terms)}));
    return card(t).child(row().child(heading('参与者',t)).child(fill()).child(txt(`${actors.filter(x=>x.state[0]==='运行中').length} 个 Agent 运行中`,t.muted,13)))
      .children(actors.map(({a,state})=>v_flex().id('actor-'+a.role).gap(3).min_w(0).p(7).rounded(6).cursor_pointer().hover(b=>b.bg(t.hover))
        .on_click((_,c)=>this.gotoStage(c,s,a.role)).child(row().child(heading(`${a.label||LABEL[a.role]} · ${name(a.profile,a.role)}`,t,15)).child(badge(t,...state)))
        .child(txt(a.profile.harness==='program'?'':`${a.reportedModel||a.profile.model||'模型未记录'} · ${model(a.profile)}`,t.muted,13))));
  }
  focus(t,s) {
    const step=s.stages.find(x=>x.role===s.step), actor=s.actors.find(x=>x.role===s.step);
    if(s.mode==='blocked')return card(t).border_color(t.blocked).child(heading(s.issue?.kind||'等待处理',t))
      .child(txt(s.issue?.detail,t.foreground)).child(row().child(button('process','查看证据并处理 →',(_,c)=>this.openTask(c,s.run,'process'),'primary')));
    if(s.mode==='done')return card(t).child(heading('交付物已确认',t)).child(txt('可回看程序验收与已有版本。',t.muted))
      .child(row().child(button('done-artifacts','查看验收与版本 →',(_,c)=>this.openTask(c,s.run,'artifact'))));
    if(s.mode==='cancelled'||!s.managed)return empty(t,s.mode==='cancelled'?'已停止后续派工，历史记录仍保留。':'这条是旧版 CLI 演练记录，不通过工作台重派。');
    const elapsed=liveRun(s)&&step?.started&&!step?.ended?`  ·  已 ${duration(Date.now()/1000-step.started)}`:'';
    return card(t).border_color(t.accent).child(heading(`${LABEL[s.step]} · ${step?.label||s.status}`,t)).child(txt(
      `${actor?profile(actor.profile,s.step):s.jobs?.length?'各子任务在独立本机会话执行':'内置程序核对交付物'}${elapsed}`,t.muted))
      .child(row().child(button('current-stage','查看当前步骤 →',(_,c)=>this.gotoStage(c,s,s.step),'primary'))
        .child(button('pause','暂停派工…',(_,c)=>this.openTask(c,s.run,'process'))));
  }
  eventCard(t,e,s,compact=false) {
    const open=this.expanded.has(e.key), long=e.collapsed||e.body.length>220;
    const a=s.actors.find(x=>x.role===e.role);
    const source=e.who==='person'?'我':e.who==='agent'&&a?`${a.label||LABEL[e.role]} · ${name(a.profile,e.role)}`:'工作台';
    return v_flex().flex_none().gap(5).pt(7).pb(7).child(row().child(heading(source,t,14)).child(txt(e.label,color(t,e.tone),14))
      .child(fill()).child(txt(clock(e.at),t.muted,13)))
      .when(!!e.body&&(!e.collapsed||open),b=>b.child(txt(long&&!open?e.body.slice(0,220)+'…':e.body,t.foreground,15)))
      .child(row().when(long,b=>b.child(button('expand-'+e.key,open?'收起':'展开',(_,c)=>{open?this.expanded.delete(e.key):this.expanded.add(e.key);c.notify();})))
        .when(!!e.body&&(!long||open),b=>b.child(button('copy-'+e.key,'复制',(_,c)=>{c.write_to_clipboard(e.body);this.message='已复制。';c.notify();})))
        .when(!compact&&!!a&&e.kind!=='stage'&&a.profile.harness!=='program',b=>b.child(button('thread-'+e.key,'查看会话',(_,c)=>this.openSession(c,s.run,e.role)))));
  }
  timeline(t,s,entries,session=false) {
    if(!entries.length)return empty(t,'还没有可回看的记录。');
    const box=card(t).gap(5);
    const visible=entries.slice(-this.limit);
    if(entries.length>visible.length)box.child(button('older',`查看更早事件 · 还有 ${entries.length-visible.length} 条`,(_,c)=>{this.limit+=24;c.notify();}));
    let at;
    for(const e of visible){if(e.round!==at){at=e.round;box.child(txt(`第 ${at} 轮${at>1?' · 返工':''}`,t.accent,14).font_semibold());}
      box.child(this.eventCard(t,e,s,session)).child(line(t));}
    return box;
  }
  artifacts(t,s,compact=false) {
    const versions=compact?s.versions.filter(v=>v.current):s.versions;
    if(!versions.length)return empty(t,compact?'没有当前工件的验收快照。':'尚无程序验收快照。');
    const box=v_flex().gap(10).flex_none();
    for(const [i,v] of versions.entries()) {
      const expanded=this.expanded.has(v.key), show=compact||expanded||(i===0&&v.artifact.length<=2100);
      box.child(card(t).child(row().child(heading(`第 ${v.round} 轮 · ${s.source}`,t,16)).child(badge(t,v.label,v.passed?'done':'wait'))
        .child(txt(v.current?'当前验收版本':'历史证据',t.muted,13))
        .child(txt(`需求 v${v.revision}`,t.muted,13)))
        .when(show,b=>b.child(txt(v.artifact||'无差异或无快照正文。',t.foreground,15).bg(t.raised).p(10).rounded(7)))
        .child(txt(v.output,t.muted,14))
        .when(!!v.review,b=>b.child(txt(`审查依据：${v.review.findings}`,t.foreground)))
        .child(row().when(!compact&&(i>0||v.artifact.length>2100),b=>b.child(button('artifact-'+v.key,expanded?'收起版本':'展开版本',(_,c)=>{
          expanded?this.expanded.delete(v.key):this.expanded.add(v.key);c.notify();})))
          .when(show&&!!v.artifact,b=>b.child(button('copy-'+v.key,'复制工件快照',(_,c)=>{c.write_to_clipboard(v.artifact);this.message='已复制。';c.notify();})))
          .child(txt(`SHA-256 ${v.sha.slice(0,12)}…`,t.muted,12))));
    }
    return box;
  }
  treeNode(t,s,n,first=true) {
    const selected=this.selectedNode===n.id;
    const tile=v_flex().id('tree-node-'+n.id).min_w(0).gap(3).px(10).py(7).rounded(7)
      .bg(selected?t.selected:t.raised).border(1).border_color(selected?t.accent:t.border)
      .cursor_pointer().hover(b=>b.bg(t.hover)).on_click((_,c)=>this.selectNode(c,s.run,n.id))
      .child(row().child(heading(n.title,t,15)).child(badge(t,n.label,n.tone)))
      .when(!!n.path,b=>b.child(txt(n.path,t.muted,12)))
      .when(!!n.needs?.length,b=>b.child(txt('依赖 '+n.needs.map(d=>d.title).join('、'),t.muted,12)));
    const branch=v_flex().min_w(0).gap(6).child(tile);
    if(n.children.length)branch.child(v_flex().min_w(0).gap(6).ml(13).pl(12).border_l(1).border_color(t.border)
      .children(n.children.map(child=>this.treeNode(t,s,child,false))));
    if(first)return branch;
    return h_flex().min_w(0).items_start().child(div().mt(20).w(10).h(1).bg(t.border)).child(branch.flex_1());
  }
  openLead(c,s){
    c.spawn(async cx=>{
      try {
        const o=await this.call('origin',{run:s.run});
        if(o.chat&&o.provider==='pi')openOverlay({mod:'chat',kind:'dialog',width:0.84,height:0.85,
            props:{chat:o.chat,peek:o.terminal,provider:'pi'}});
        else run('terminal.peek',{terminal:o.terminal});
      } catch(e){this.error=e.message||String(e);cx.notify();}
    });
  }
  nodeDetails(t,s,n){
    const route=s.routing, actor=s.actors.find(a=>a.role===n.role);
    const box=card(t).child(row().child(heading(n.title,t)).child(badge(t,n.label,n.tone)));
    if(actor?.profile?.model&&actor.profile.harness!=='program')box.child(txt(profile(actor.profile,actor.role),t.muted,13));
    if(actor?.identity?.session)box.child(row()
      .child(button('node-history-'+n.id,'会话记录 →',(_,c)=>this.openSession(c,s.run,n.role)))
      .child(this.origin(actor,t)));
    if(['route','direct'].includes(n.id)||n.id.startsWith('self-')){
      if(route?.origin)box.child(button('lead-origin',route.origin.chat?'跳到发起会话 ↗':'查看发起终端 ↗',(_,c)=>this.openLead(c,s)));
      else box.child(txt('此任务没有可验证的 Herdr 发起会话地址。',t.muted,13));
    }
    if(n.id==='root'||n.id==='direct')box.child(heading('收到的需求',t,15)).child(txt(s.requirement,t.foreground))
      .when(!!s.criteria,b=>b.child(txt('必含文字：'+s.criteria,t.muted,13)));
    if(n.id==='route')box.child(heading('分流理由',t,15)).child(txt(route?.reason||'这单在自动分流之前创建，或由工作台手动派工。',t.foreground))
      .when(!!route?.policy,b=>b.child(txt(`本单策略：总数 ${route.policy.maxWorkers} · 同时执行 ${route.policy.maxConcurrent} · ${clock(route.at)}`,t.muted,13)));
    if(n.id==='direct'&&s.collaboration?.directScope?.project)box.child(txt(`原委托项目：${s.collaboration.directScope.project}`,t.muted,13));
    if(n.id==='direct'&&n.children.length)box.child(txt('点击分项节点查看它接到的主线要求。分项都由同一会话处理，没有 Agent 工单。',t.muted,13));
    if(n.id==='direct')box.child(heading('主会话回执',t,15)).child(txt(s.collaboration?.directReceipt?.body||'主会话尚未登记交付。',t.foreground))
      .child(txt('没有委派其他 Agent，也没有运行器验收。',t.muted,13));
    if(n.id.startsWith('self-'))box.child(txt('此分项由主会话处理；没有单独回执。',t.muted,13));
    if(n.scope)box.child(heading('分项要求',t,15)).child(txt(n.scope,t.foreground))
      .when(!!n.criteria,b=>b.child(txt('必含文字：'+n.criteria,t.muted,13)));
    if(n.needs?.length)box.child(row().child(txt('前置节点',t.muted,13)).children(n.needs.map(d=>button('dependency-'+d.id,d.title+' →',(_,c)=>this.selectNode(c,s.run,d.id)))));
    if(n.endpointWait&&s.mode!=='cancelled'){
      const q=n.endpointWait;
      box.child(txt(`端点 :${q.port} · ${clock(q.at)} 开始等待 · 没有发送工单`,t.blocked,14))
        .child(txt(`占用来源：${q.run} / ${q.role}。等待不消耗该节点的生成时限。`,t.muted,13));
    }
    if(n.error)box.child(txt(n.error,t.blocked,14));
    if(actor?.nativeStopped)box.child(txt('原 ACP 进程已退出，不能在原会话重试。已保留证据，不自动换会话或重发。',t.blocked,14));
    if(n.sha)box.child(txt(`已验证文件 · SHA-256 ${n.sha.slice(0,12)}…`,t.muted,13));
    if(n.id==='planner'&&actor?.profile?.harness==='program')box.child(heading('收到的需求',t,15))
      .child(txt(s.requirement,t.foreground,14)).child(txt('直传主线需求，没有额外启动规划 Agent。',t.muted,13));
    if(n.id==='worker'&&n.children.length)box.child(txt('点左侧具体分支查看其工单和回执。依赖来自已记录的任务书，不按显示位置推断。',t.muted,14));
    if(n.id==='verify'){
      box.child(heading('验收回执',t,15));
      for(const v of s.versions)box.child(line(t)).child(txt(`v${v.revision} · 第 ${v.round} 轮 · ${v.label} · ${v.current?'当前':'历史'}`,color(t,v.passed?'done':'wait'),13)).child(txt(v.output,t.foreground,14));
      if(!s.versions.length)box.child(txt('没有记录到验收结果。',t.muted,14));
      else box.child(button('node-artifacts','查看交付物 →',(_,c)=>this.openTask(c,s.run,'artifact')));
    }
    if(n.id==='reviewer'&&!actor?.identity?.session)box.child(txt(s.issue?.detail&&s.step==='reviewer'?s.issue.detail:n.label,t.muted,14))
      .when(s.mode==='blocked'&&s.step==='reviewer',b=>b.child(button('node-process','处理任务 →',(_,c)=>this.openTask(c,s.run,'process'))));
    const attempts=[...(n.attempts||[])].reverse();
    if(attempts.length){
      const attempt=attempts.find(a=>a.id===this.nodeAttempt)||attempts[0];
      const inputs=s.feed.filter(e=>e.attempt===attempt.id&&['dispatch','received'].includes(e.kind));
      const returns=s.feed.filter(e=>e.attempt===attempt.id&&['generation','cancel_requested','cancel_result','receipt','reply','settled'].includes(e.kind));
      const tm=attempt.timing||{}, span=(start,end)=>start&&end&&end>=start?duration(end-start):'未记录';
      const lease=(s.endpointLeases||[]).find(l=>l.run===s.run&&l.attempt===attempt.id&&l.phase==='unconfirmed');
      const received=inputs.find(e=>e.kind==='received');
      box.child(line(t)).child(this.filters('node-attempt-',attempts.map(a=>[a.id,`v${a.revision} · 第 ${a.round} 轮 · ${a.status}`]),attempt.id,id=>{this.nodeAttempt=id;this.expanded.clear();}))
        .child(heading(received?'收到的任务':'已记录的派工',t,15));
      if(received)box.child(this.eventCard(t,{...received,collapsed:false},s,true));
      else for(const e of inputs)box.child(this.eventCard(t,e,s,true));
      if(!attempt.received)box.child(txt('仅登记工单，未确认对方收到。',t.blocked,13));
      if(tm.requested&&(tm.generation||tm.cancelRequested||tm.queued))box.child(txt([
        tm.queued?`端点等待 ${span(tm.queued,tm.admitted)}`:null,
        `发出请求 ${clock(tm.requested)}`,
        `首个生成信号 ${span(tm.requested,tm.generation)}`,
        tm.generation?`生成至${tm.cancelRequested?'取消请求':'轮次结束'} ${span(tm.generation,tm.cancelRequested||tm.ended)}`:null,
        tm.cancelRequested?`取消等待 ${span(tm.cancelRequested,tm.cancelResult)}`:null,
      ].filter(Boolean).join(' · '),t.muted,13));
      if(lease)box.child(txt(`端点 :${lease.port} 仍暂停准入。先确认旧请求结束；若无法确认，请在 Splash 停止并重新启动本机服务，再核验新进程。`,t.blocked,13))
        .child(button('release-endpoint-'+attempt.id,'核验服务已重启（不重新派工）',this.busy?null:(_,c)=>this.mutate(c,'release-endpoint',
          {run:s.run,version:s.version,attempt:attempt.id},()=>{this.message='已解除原端点占用，未重新派工。';})));
      box.child(line(t)).child(heading('回执与回复',t,15));
      if(!returns.length)box.child(txt('本轮还没有回执。',t.muted,14));
      for(const e of returns)box.child(this.eventCard(t,e,s,true));
    } else if(n.hasSession||n.scope)box.child(txt('尚无工单或回执。',t.muted,13));
    return box;
  }
  tree(t,s){
    if(!s.tree)return empty(t,'没有可读取的流程树。');
    const lookup=(n,id)=>n.id===id?n:n.children.map(k=>lookup(k,id)).find(Boolean);
    const selected=lookup(s.tree,this.selectedNode)||s.tree.children[0]||s.tree;
    const policy=s.executionPolicy||s.routing?.policy;
    const workerCount=s.kind==='direct'?0:(s.jobs.length||1);
    const graph=card(t).child(heading('任务流程树',t,17))
      .when(!!policy,b=>b.child(txt(`分配 ${workerCount} 个执行者 · 上限 ${policy.maxWorkers} · 任务并发上限 ${policy.maxConcurrent} · 同端点 1`,t.muted,13)))
      .child(this.treeNode(t,s,s.tree));
    const details=this.nodeDetails(t,s,selected);
    if(this.width>=900)return h_flex().items_start().gap(12).w_full().child(v_flex().w(310).flex_none().child(graph))
      .child(v_flex().flex_1().min_w(0).child(details));
    return v_flex().min_w(0).gap(10).child(graph).child(details);
  }
  capacityPage(t){
    if(!this.executionPolicy||!this.policyDefaults||this.readingSettings)return empty(t,'正在读取执行上限…');
    const max=Array.from({length:6},(_,i)=>i+1),p=this.executionPolicy;
    const select=(id,label,key)=>v_flex().gap(6).child(txt(label,t.foreground,14))
      .child(row().children(max.filter(n=>key==='maxConcurrent'?n<=p.maxWorkers:true).map(n=>button(`${id}-${n}`,String(n),this.busy?null:(_,c)=>{
        const next={...this.executionPolicy,[key]:n};if(next.maxConcurrent>next.maxWorkers)next.maxConcurrent=n;
        this.executionPolicy=next;c.notify();},p[key]===n?'selected':'plain'))));
    const changed=p.maxWorkers!==this.policyDefaults.maxWorkers||p.maxConcurrent!==this.policyDefaults.maxConcurrent;
    return [this.titlebar(t,'执行代理上限','只影响新任务。已登记任务保留原设置。'),
      card(t).child(select('pool-total','每单最多执行 Agent · 1–6', 'maxWorkers'))
        .child(select('pool-parallel','同时执行 Agent · 不超过总数','maxConcurrent'))
        .child(txt('同一本机端点只允许 1 张在途工单；独立分项会在发送前排队。任务并发设为 1 时，新任务不自动选择并行。',t.muted,13))
        .child(row().child(button('save-pool','保存执行上限',changed&&!this.busy?(_,c)=>this.mutate(c,'execution-policy',
          {policy:p,defaults:this.policyDefaults},(v,c)=>{this.policyDefaults=v;this.executionPolicy={...v};this.message='执行上限已保存。';c.notify();}):null,'primary')))];
  }
  graph(t,s) {
    const jobs=s.jobs;
    const box=card(t).child(row().child(heading('子任务与依赖',t)).child(fill())
      .child(txt(`${jobs.filter(n=>n.state==='passed').length}/${jobs.length} 已验证 · 至多同时派发 ${s.executionPolicy?.maxConcurrent||2} 个`,t.muted,13)))
      .child(txt('前置工件通过后才派发下游；验证后的分支不会跟随局部重试重跑。',t.muted,14));
    for(const n of jobs){
      const needs=n.needs||[], blocked=needs.filter(id=>jobs.find(j=>j.id===id)?.state!=='passed');
      const state=n.state==='waiting'&&blocked.length?['等前置','']:n.endpointWait?['等待本机端点','wait']:nodeState[n.state]||['未知',''];
      box.child(line(t)).child(row().child(heading(`${n.id} · ${n.path}`,t,16)).child(badge(t,...state)))
        .child(txt(needs.length?`前置：${needs.join('、')}${blocked.length?' · 待通过 '+blocked.join('、'):''}`:'前置：无，可独立执行',t.muted,13))
        .child(txt(n.text,t.foreground,14)).when(!!n.error,b=>b.child(txt(n.error,t.blocked,14)))
        .when(!!n.sha256,b=>b.child(txt(`候选 SHA-256 ${n.sha256.slice(0,12)}…`,t.muted,13)))
        .child(row().child(button('node-history-'+n.id,'查看子任务会话 →',(_,c)=>this.openSession(c,s.run,n.role))));
    }
    return box;
  }
  askAction(c,s,cmd,node){this.confirm={version:s.version,cmd,node};c.notify();}
  act(c,s,cmd){const node=this.confirm?.node;this.confirm=null;this.mutate(c,cmd,{run:s.run,version:s.version,node,note:['retry','answer','replan'].includes(cmd)?this.feedback.value():'',messageId:s.collaboration?.question?.id,cloudOK:cmd==='review'||cmd==='retry'},(_,c)=>{
    this.feedback.set_value('');this.message='操作已记录。';c.notify();});}
  process(t,s) {
    if(!s.managed||['done','cancelled'].includes(s.mode))return empty(t,'此任务不再派工。历史记录与验收证据保留。');
    const issue=s.issue, a=s.actors.find(a=>a.role===(s.step==='verify'?'worker':s.step));
    const canRework=rework.includes(issue?.kind);
    const cmd=this.confirm?.cmd;
    const btn=(cmd,label,primary=false)=>button('ask-'+cmd,label,this.busy?null:(_,c)=>this.askAction(c,s,cmd),primary?'primary':'plain');
    const box=v_flex().gap(10).flex_none().child(card(t).child(heading(issue?.kind||'管理当前运行',t))
      .child(txt(issue?.detail||'暂停只阻止后续派工，并不一定停止当前轮次。',t.foreground))
      .child(txt(`${LABEL[s.step]} · 第 ${s.round} 轮${issue?.at?' · '+clock(issue.at):''}`,t.muted,13)));
    if(issue&&s.versions.some(v=>v.current))box.child(this.artifacts(t,s,true));
    const actions=row();
    if(this.confirm)return box.child(this.confirmBox(t,s,cmd,a,canRework));
    if(s.kind==='direct')return box.child(txt('这单由发起会话处理，没有受管工单。',t.muted,14))
      .child(this.confirm?this.confirmBox(t,s,cmd,a,false):btn('cancel','取消记录…'));
    if(liveRun(s))actions.child(btn('pause','暂停后续派工'));
    if(s.jobs?.length){
      if(s.mode==='blocked'&&issue?.kind!=='等待人工确认'){
        actions.child(btn('resume','读取原工单并恢复…'));
        for(const n of s.jobs.filter(n=>n.state==='failed'&&!s.actors.find(x=>x.role===n.role)?.nativeStopped))actions.child(button('retry-node-'+n.id,`重试 ${n.id}…`,this.busy?null:(_,c)=>this.askAction(c,s,'retry',n.id)));
      }
      if(issue?.kind==='等待人工确认')actions.child(btn('approve',s.kind==='patch'?'人工认可补丁…':'认可合稿…',true));
      return box.child(actions.child(btn('cancel','取消任务…'))).child(this.graph(t,s));
    }
    if(a?.identity.session)actions.child(this.origin(a,t));
    if(a?.pending&&a.identity.native_session&&this.terminal(a,terminals())?.state==='live')actions.child(btn('interrupt','请求停止 ACP 轮次…'));
    if(issue?.kind==='等待人工确认')actions.child(btn('approve','人工认可当前工件…',true));
    if(s.collaboration?.question)actions.child(btn('answer','答复原执行者…',true));
    const planner=s.actors.find(a=>a.role==='planner');
    if(s.collaboration&&planner?.profile.harness!=='program'&&planner?.profile.route==='local'&&
      (canRework||issue?.kind==='无进展 · 需要人工处理'))actions.child(btn('replan','根据证据重规划…'));
    if(a?.nativeStopped)box.child(txt('原 ACP 进程已退出，不能重发给原会话。请在流程树核对端点状态。',t.blocked,14));
    else if((canRework||issue?.kind==='回件失败')&&(!s.collaboration||s.step!=='worker'||s.collaboration.workerTurns<s.collaboration.maxWorkerTurns))actions.child(btn('retry',canRework?'返工…':'重试该角色…'));
    else if(s.mode==='blocked'&&!unresolved.includes(issue?.kind)&&!canRework)actions.child(btn('resume','重连并恢复…',true));
    if(issue?.kind==='等待人工确认'&&s.canEscalate)actions.child(btn('review','升级云端审查…'));
    actions.child(btn('cancel','取消任务…'));
    return box.child(actions);
  }
  confirmBox(t,s,cmd,a,canRework) {
      const worker=s.actors.find(a=>a.role==='worker'),reviewer=s.actors.find(a=>a.role==='reviewer');
      const retryCloud=[...(a?.role==='planner'?['planner']:[]),'reviewer'].filter(r=>
        (canRework?r==='reviewer':true)&&s.actors.find(a=>a.role===r)?.profile.route==='cloud').map(r=>LABEL[r]);
      const node=this.confirm?.node,needsNote=cmd==='replan'||cmd==='answer'||cmd==='retry'&&(canRework||!!node);
      const workerName=worker?name(worker.profile,'worker'):'';
      const warnings={replan:'把当前问题和你的意见交给原本机规划者，再按新计划执行。需求版本不变，旧验收不算本轮通过。',answer:'将答复发回同一执行会话。它会在原需求范围内继续；若你要改目标，请从原主会话显式变更需求。',pause:'暂停后续派工；当前轮次可能仍在运行。',resume:'先核对原会话与工单。未确认送达的工单不会重新发送。',
        cancel:'撤销本任务工单，不再派发后续步骤。当前轮次可能继续；会话和旧证据不删除。',
        interrupt:'撤销本轮工单，向原 ACP 会话发送停止请求。请求已发出不代表进程已停止。',
        approve:s.kind==='patch'?'认可当前通过回放的补丁。会复核 Git HEAD 和文件摘要，不写原项目。':'认可当前验收通过的工件。提交时会重新核对文件摘要。',
        retry:node?`仅重试 ${node}，保留其他节点已验证的结果。不会重发状态不明的工单。`:canRework?`回到原${workerName}执行会话，不重跑规划，保留旧版本。${reviewer?.profile.route==='cloud'?'修订稿会送原云端审查会话复审。':'按原分工再次验收。'}`:
          `仅重试已有失败证据的角色。${retryCloud.length?'当前或后续步骤仍会使用已选云端角色：'+retryCloud.join('、')+'。':''}`,
        review:'将需求、当前工件和验收摘要发送给云端 GPT-6.3 Astra。返工后修订稿也会送至原会话复审。'};
      return card(t).border_color(t.blocked).child(heading('确认操作',t,16)).child(txt(warnings[cmd],t.foreground))
        .when(['retry','answer','replan'].includes(cmd),b=>b.child(txt(cmd==='answer'?'已确认的答复（必填）':cmd==='replan'?'重规划理由（必填）':needsNote?'返工意见（必填）':'补充意见（可选）',t.muted,13)).child(field(Textarea.new(this.feedback),t)))
        .child(row().child(button('go-back','返回',(_,c)=>{this.confirm=null;c.notify();})).child(button('confirm-'+cmd,
          cmd==='review'?'确认发送并升级':'确认',this.busy||needsNote&&!this.feedback.value().trim()?null:(_,c)=>this.act(c,s,cmd),'primary')));
  }
  collabView(t,s) {
    const x=s.collaboration;
    if(!x)return empty(t,'此任务没有绑定的主会话。');
    const box=card(t).child(heading('协作信箱',t)).child(txt(`主会话 ${x.owner} · 执行工单 ${x.workerTurns} 张`,t.muted,13));
    if(!x.messages.length)box.child(txt('没有问答来件。',t.muted));
    for(const m of x.messages){
      const pending=x.question?.id===m.id;
      box.child(line(t)).child(row().child(heading(m.kind==='ask'?'执行者提问':'主线答复',t,16))
        .child(txt(`需求 v${m.revision} · ${clock(m.at)}`,t.muted,13)).child(fill())
        .when(pending,b=>b.child(badge(t,'待答复','wait')))).child(txt(m.body,t.foreground))
        .when(!!m.draft,b=>b.child(txt('未验收草稿',t.blocked,13)).child(txt(m.draft,t.muted)));
    }
    if(x.question)box.child(button('answer-from-inbox','前往答复 →',(_,c)=>this.openTask(c,s.run,'process'),'primary'));
    if(x.decisions?.length){
      box.child(heading('主线决定与操作',t,16));
      for(const d of [...x.decisions].reverse())box.child(txt(`${clock(d.at)} · v${d.revision} · ${d.actor} · ${d.kind} ${d.reason||''}`,t.muted,14));
    }
    for(const h of x.handoffs||[])box.child(txt(`移交 ${h.previous} → ${h.owner}：${h.reason}`,t.muted,13));
    return box;
  }
  request(t,s) {return card(t).child(heading(`当前需求 · v${s.revision}`,t)).child(txt(s.requirement,t.foreground))
    .child(heading('必含文字',t,15)).child(txt(s.criteria||'未指定',t.muted))
    .child(heading('本次分工',t,15)).children(s.actors.map(a=>txt(`${a.label||LABEL[a.role]}：${profile(a.profile,a.role)}`,t.foreground,14)))
    .children((s.collaboration?.revisions||[]).map(v=>v_flex().gap(4).child(line(t)).child(heading(`历史需求 v${v.revision}`,t,15)).child(txt(`变更原因：${v.reason}`,t.muted)).child(txt(v.task.text,t.muted))));}
  detailPage(t,s) {
    const tabs=[['tree','流程树'],['activity','最近动态'],['timeline','时间线'],['request','需求'],['process','处理']];
    if(s.kind!=='direct')tabs.splice(3,0,['artifact','交付物']);
    if(s.collaboration&&s.kind!=='direct')tabs.splice(2,0,['collab','协作信箱']);
    const controls=row().child(badge(t,...status(s))).when(!s.jobs?.length&&s.kind!=='direct',b=>b.child(button('reuse','按此新建',(_,c)=>this.newTask(c,s))));
    const recent=s.feed.filter(e=>!e.collapsed&&!['dispatch','received','started','settled'].includes(e.kind)).slice(-5).reverse();
    const content=this.tab==='tree'?this.tree(t,s):this.tab==='graph'?this.graph(t,s):this.tab==='collab'?this.collabView(t,s):this.tab==='timeline'?this.timeline(t,s,s.feed):this.tab==='artifact'?this.artifacts(t,s):this.tab==='request'?this.request(t,s):
      this.tab==='process'?this.process(t,s):recent.length?card(t).children(recent.map(e=>this.eventCard(t,e,s))):empty(t,'暂无动态，等待工单登记。');
    const budget=s.collaboration&&s.kind!=='direct'?card(t).child(heading('本机协作限制',t,15))
      .child(txt(`${s.jobs?.length?`工单 ${s.collaboration.workerTurns} 张 · 每节点最多 ${s.collaboration.maxWorkerTurns} 轮`:`执行轮次 ${s.collaboration.workerTurns}/${s.collaboration.maxWorkerTurns}`} · 请求 ${s.collaboration.workerRequests}/${s.collaboration.maxWorkerRequests} · 已知 token ${s.collaboration.workerTokens}/${s.collaboration.maxWorkerTokens}${s.collaboration.usageIncomplete?'（部分未上报）':''}`,t.muted,13))
      .when(!!s.collaboration.autoRepair,b=>b.child(txt('已开启有界自动返工 · 只在本机执行',t.accent,13))):null;
    const main=v_flex().flex_1().min_w(0).gap(10).when(!['process','tree'].includes(this.tab)&&s.kind!=='direct',b=>b.child(this.focus(t,s)))
      .child(this.filters('tab-',tabs,this.tab,tab=>{this.tab=tab;this.confirm=null;this.limit=24;this.expanded.clear();}))
      .when(this.tab==='tree'&&s.mode==='blocked',b=>b.child(row().child(txt(s.issue?.kind,t.blocked,14))
        .child(button('tree-issue','查看证据并处理 →',(_,c)=>this.openTask(c,s.run,'process')))))
      .child(content).when(!!budget,b=>b.child(budget));
    const cloud=s.actors.filter(a=>a.profile.route==='cloud').map(a=>a.label||LABEL[a.role]);
    const hints=card(t).child(heading(s.collaboration?.workspace?'项目上下文（只读绑定）':'这次要做什么',t,16)).child(txt(s.requirement.length>175?s.requirement.slice(0,175)+'…':s.requirement,t.foreground,14))
      .when(!!s.collaboration?.workspace,b=>b.child(txt(`${s.collaboration.workspace.branch} · ${s.collaboration.workspace.head.slice(0,12)} · ${s.collaboration.workspace.dirty?'工作区含未提交改动':'工作区干净'} · ${s.jobs?.length?'只读基线，不写原项目':'只读绑定，Worker 仍在隔离样例执行'}`,t.muted,13)))
      .child(txt(`云端发送环节：${cloud.length?cloud.join('、'):'无'}`,t.muted,13))
      .child(button('to-request','查看需求与分工 →',(_,c)=>this.openTask(c,s.run,'request')));
    const participants=this.participants(t,s);
    const columns=this.tab==='tree'||s.kind==='direct'?main:this.width>=1060?h_flex().items_start().gap(14).w_full().child(main).child(v_flex().w(276).flex_none().gap(10).child(participants).child(hints))
      :v_flex().gap(10).child(participants).child(main).child(hints);
    return [row().child(button('back-tasks','← 全部任务',(_,c)=>this.go(c,'tasks'))).child(txt('任务详情',t.muted,13)),
      this.titlebar(t,s.title,`${type(s)} · ${s.created?day(s.created)+' '+clock(s.created)+' 创建':'创建时间未记录'} · ${s.feed.length} 条事件`,controls),
      columns];
  }
  sessionPage(t,s) {
    const a=s.actors.find(a=>a.role===this.role);
    if(!a)return [empty(t,'该角色没有会话。')];
    const terms=terminals(), entries=s.feed.filter(e=>e.role===a.role), i=a.identity;
    return [row().child(button('back-task','← 任务详情',(_,c)=>this.openTask(c,s.run))).child(button('back-sessions','历史会话',(_,c)=>this.go(c,'sessions'))),
      this.titlebar(t,`${a.label||LABEL[a.role]} · ${name(a.profile,a.role)}`,s.title,badge(t,...this.sessionStatus(a,terms))),
      card(t).child(row().child(txt(profile(a.profile,a.role),t.foreground)).child(fill()).child(this.origin(a,t)))
        .child(txt(`${a.reportedModel&&a.reportedModel!==a.profile.model?'返回模型：'+a.reportedModel+'  ·  ':''}${a.tokens?'已记录 '+a.tokens.toLocaleString()+' tokens':'用量未记录'}`,t.muted,13))
        .child(txt(i.native_session||i.chat?`原会话：${i.native_session||i.chat}`:'尚无原会话标识。',t.muted,12))
        .child(txt('这里只展示被工作台记录的可见内容，不是模型内部推理或完整原生日志。',t.muted,13)),
      heading('派工与回复',t),this.timeline(t,s,entries,true)];
  }
  render() {
    const t=theme();
    const root=v_flex().id('root').size_full().bg(t.canvas).text_color(t.foreground).on_size_change((s,c)=>{
      const width=Math.round(s.width/(settings()?.zoom||1));if(width!==this.width){this.width=width;c.notify();}});
    const wide=this.width>=850, s=this.detail;
    const body=v_flex().id('body').min_w(0).min_h(0).flex_1().overflow_y_scrollbar().track_scroll(this.scroll).p(wide?22:14).gap(12);
    if(this.error||this.settingsError||this.readError)body.child(card(t).border_color(t.blocked).child(txt(this.error||this.settingsError||this.readError,t.foreground)));
    if(this.message)body.child(row().child(txt(this.message,t.accent,13)).child(button('dismiss','知道了',(_,c)=>{this.message='';c.notify();})));
    if(this.data.unreadable.length)body.child(txt('无法读取的记录：'+this.data.unreadable.join('、'),t.blocked,13));
    const views={overview:()=>this.overview(t),tasks:()=>this.list(t),sessions:()=>this.sessions(t),issues:()=>this.issues(t),
      new:()=>this.editor(t),roles:()=>[this.titlebar(t,'默认角色配置','只对以后新建的任务生效。'),this.rolesForm(t,false)],
      detail:()=>this.detailPage(t,s),session:()=>this.sessionPage(t,s),capacity:()=>this.capacityPage(t),entry:()=>[this.titlebar(t,'在 Herdr 找到 AgentFlow','工作台直接读取本机任务账本。'),
        card(t).child(heading('命令面板',t)).child(txt('按 ⌘⇧P，搜索「AgentFlow · 任务工作台」。关闭工作台不会停止任务。',t.foreground)),
        card(t).child(heading('常驻工作台标签页',t)).child(txt('在当前空间保留标签页，不修改全局布局或快捷键。',t.muted))
          .child(this.isTab?txt('当前已在 AgentFlow 标签页。',t.foreground):button('entry-tab','打开 AgentFlow 标签页 →',()=>this.openTab(),'primary'))]};
    const wait=(['detail','session'].includes(this.page)&&!s)||(!this.loaded&&['overview','tasks','sessions','issues'].includes(this.page));
    if(wait)body.child(empty(t,this.loading||!this.loaded?'正在读取本机任务账本…':'没有找到此任务。'));
    else body.children((views[this.page]||views.overview)());
    root.child(this.header(t));
    if(wide)return root.child(h_flex().flex_1().min_h(0).child(this.navigation(t,true)).child(body));
    return root.child(this.navigation(t,false)).child(body);
  }
}
