const GROUPS=new Set(['general','strategy','ajrak']);
export const schema=`
CREATE TABLE IF NOT EXISTS chat_messages (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 group_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 username TEXT NOT NULL,
 text TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS chat_group_recent ON chat_messages(group_id,id);
`;
function signed(request){const id=request.headers.get('x-websim-user-id');return id&&request.headers.get('x-websim-user-is-anonymous')!=='true'?id:null}
export default {async fetch(request,env){const url=new URL(request.url),userId=signed(request),username=request.headers.get('x-websim-username');
 if(url.pathname==='/api/me'&&request.method==='GET'){if(!userId)return Response.json({error:'Sign in with a Websim account to continue.'},{status:401});return Response.json({userId,username,avatarUrl:username?'https://images.websim.com/avatar/'+encodeURIComponent(username):null})}
 if(url.pathname==='/api/chat-history'&&request.method==='GET'){if(!userId)return Response.json({error:'Sign in required.'},{status:401});const group=url.searchParams.get('group')||'general';if(!GROUPS.has(group))return Response.json({error:'Unknown chat group.'},{status:400});const {results}=await env.DB.prepare('SELECT id,user_id,username,text,created_at FROM chat_messages WHERE group_id=? ORDER BY id DESC LIMIT 50').bind(group).all();return Response.json({messages:results.reverse()})}
 return new Response('Not found',{status:404});}};
const members=new Map();
export const room={async onConnect(conn){if(conn.identity!=='user'){conn.close(4001,'Sign in with a Websim account to chat.');return}conn.send({type:'chat-ready'})},async onMessage(conn,message,room,env){if(conn.identity!=='user'||!conn.userId)return;let data;try{data=JSON.parse(message)}catch{return}if(data.type==='join'){const group=String(data.group||'');if(!GROUPS.has(group))return;const previous=members.get(conn.id);if(previous)conn.unsubscribe('chat:'+previous);members.set(conn.id,group);conn.subscribe('chat:'+group);conn.send({type:'group-joined',group});return}if(data.type!=='chat')return;const group=members.get(conn.id);if(!group||!GROUPS.has(group))return;const text=room.censor(String(data.text||'')).trim().slice(0,240);if(!text)return;const username=conn.username||'Player',createdAt=Date.now();const result=await env.DB.prepare('INSERT INTO chat_messages(group_id,user_id,username,text,created_at) VALUES(?,?,?,?,?)').bind(group,conn.userId,username,text,createdAt).run();room.publish('chat:'+group,{type:'chat-message',group,message:{id:result.meta?.last_row_id||null,user_id:conn.userId,username,text,created_at:createdAt}})},async onClose(conn){const group=members.get(conn.id);if(group)conn.unsubscribe('chat:'+group);members.delete(conn.id)}};