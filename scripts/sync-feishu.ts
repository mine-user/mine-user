import { FeishuClient } from "../server/integrations/feishu/client";
import { getFeishuBitableConfig,getFeishuConfig } from "../server/integrations/feishu/config";
import { listBitableRecords } from "../server/integrations/feishu/bitable";
import { listDocumentBlocks } from "../server/integrations/feishu/docx";
import { mapPublishedRecords } from "../server/integrations/feishu/content";
import { documentBlocksToMarkdown } from "../server/integrations/feishu/docx-markdown";
import { cacheDriveMedia } from "../server/integrations/feishu/media-cache";
import { readContentSnapshot,writeContentSnapshot } from "../server/integrations/feishu/snapshot";
function configured():boolean { return Boolean(process.env.FEISHU_APP_ID&&process.env.FEISHU_APP_SECRET&&process.env.FEISHU_BITABLE_APP_TOKEN&&process.env.FEISHU_BITABLE_TABLE_ID); }
async function main() {
  if(!configured()){
    if(process.env.FEISHU_SYNC_REQUIRED==="true") throw new Error("FEISHU_SYNC_REQUIRED is true but Feishu credentials are incomplete.");
    console.log("Feishu sync skipped: credentials missing; Markdown or the last local snapshot remains available.");
    return;
  }
  try {
    const config=getFeishuConfig(); const base=getFeishuBitableConfig(config); const client=new FeishuClient(config);
    const records=await listBitableRecords(client,base.appToken,base.tableId); const mapped=mapPublishedRecords(records,config);
    const media=new Map<string,string>(); const posts=[];
    for(const item of mapped) {
      const blocks=await listDocumentBlocks(client,item.documentToken); let content=documentBlocksToMarkdown(blocks);
      const tokens=new Set<string>(); for(const m of content.matchAll(/feishu-media:([^\s)]+)/g)) tokens.add(m[1]);
      if(item.coverToken) tokens.add(item.coverToken);
      for(const t of tokens) if(!media.has(t)) media.set(t,(await cacheDriveMedia(client,t)).url);
      for(const [t,url] of media) content=content.replaceAll(`feishu-media:${t}`,url);
      posts.push({...item,image:item.coverToken?media.get(item.coverToken):item.image,content});
    }
    writeContentSnapshot(posts,records.length);
    console.log(`Feishu sync successful: ${posts.length} published posts from ${records.length} records.`);
  } catch(error) {
    const snapshot=readContentSnapshot();
    const reason=error instanceof Error?error.message:"Unknown Feishu sync error.";
    if(snapshot){console.warn(`Feishu sync failed; retaining last successful snapshot (${snapshot.length} posts). ${reason}`);}
    else {console.warn(`Feishu sync failed and no snapshot exists; using Markdown fallback. ${reason}`);}
    if(process.env.FEISHU_SYNC_REQUIRED==="true") process.exitCode=1;
  }
}
main();
