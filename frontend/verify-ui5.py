"""Kiểm tra phản hồi UI khi cookie chứa session hết hạn thật, không mock401."""
import sys,json
from pathlib import Path
from playwright.sync_api import sync_playwright
cfg=json.load(sys.stdin);out=Path(cfg['output']);out.mkdir(parents=True,exist_ok=True);checks=[];errors=[];events=[]
with sync_playwright() as p:
 browser=p.chromium.launch(headless=True)
 for width in [1366,768]:
  context=browser.new_context(viewport={'width':width,'height':768});context.add_cookies([dict(name='datalens_session',value=cfg['expired_token'],url=cfg['origin']+'/api',httpOnly=True,sameSite='Lax')]);page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
  page.goto(cfg['origin']+'/#/datasets/1/batches/2?tab=results&run_id=3',wait_until='networkidle');page.get_by_role('heading',name='Chào mừng trở lại',exact=True).wait_for();assert page.get_by_label('Tên đăng nhập',exact=True).is_visible();assert page.get_by_label('Mật khẩu',exact=True).is_visible();assert page.locator('.violation-list').count()==0;page.screenshot(path=str(out/f'expired-on-entry-{width}.png'),full_page=True);checks.append(f'{width}px: token expired on entry shows login form');context.close()
 context=browser.new_context(viewport={'width':1366,'height':768});context.add_cookies([dict(name='datalens_session',value=cfg['valid_token'],url=cfg['origin']+'/api',httpOnly=True,sameSite='Lax')]);page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 page.on('response',lambda r:events.append(dict(method=r.request.method,url=r.url,status=r.status)) if r.status==401 or r.request.method=='POST' else None)
 page.goto(cfg['origin']+'/#/datasets/1/batches/2?tab=results&run_id=3',wait_until='networkidle');page.get_by_role('heading',name='Các lỗi cần kiểm tra lại',exact=True).wait_for();page.get_by_role('button',name='Nhận xử lý',exact=True).first.wait_for();page.screenshot(path=str(out/'before-expiry-1366.png'),full_page=True)
 context.add_cookies([dict(name='datalens_session',value=cfg['expired_token'],url=cfg['origin']+'/api',httpOnly=True,sameSite='Lax')]);page.get_by_role('button',name='Nhận xử lý',exact=True).first.click();page.get_by_role('heading',name='Chào mừng trở lại',exact=True).wait_for();page.get_by_text('Phiên không còn hiệu lực. Vui lòng đăng nhập lại.',exact=True).wait_for();assert page.locator('.violation-list').count()==0;page.screenshot(path=str(out/'expired-during-action-1366.png'),full_page=True);page.wait_for_timeout(500)
 posts=[e for e in events if e['method']=='POST'];assert len(posts)==1 and posts[0]['status']==401,posts;assert not errors,errors
 checks.append('Valid page then actual expired cookie: claim401 shows explicit login message, unmounts business view, no retry')
 (out/'verification.json').write_text(json.dumps(dict(checks=checks,network=events,page_errors=errors,post_attempts=len(posts)),ensure_ascii=False,indent=2),encoding='utf-8');browser.close()
print(json.dumps(dict(passed=len(checks),screenshots=len(list(out.glob('*.png')))),ensure_ascii=False))
