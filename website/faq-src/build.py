"""Builds website/faq-page.html: the whole FAQ page as one Squarespace Code block.

The questions and answers are in GROUPS below. Answers are HTML, so links work.
Run `python3 website/faq-src/build.py` after changing anything here.
"""
import pathlib

HERE = pathlib.Path(__file__).parent
OUT = HERE.parent / 'faq-page.html'

PHONE = '(205) 305-2881'
TEL = 'tel:+12053052881'
EMAIL = 'will@jordanxcclinic.com'

GROUPS = [
    ('basics', 'The basics', 'What the clinic is, when it meets, and who it&rsquo;s for.', [
        ('What is the Jordan XC Clinic?',
         'A 9-week summer cross country camp for middle and high school runners in the Birmingham area. '
         'Most running camps last only a few days. The Jordan XC Clinic runs all summer, building your athlete&rsquo;s '
         'fitness step by step right up to the start of the fall cross country season.'),
        ('When will you meet to train?',
         'We will be meeting every Wednesday and Friday from June 2nd to July 30th, from 8:30 AM to 9:30&ndash;10 AM. '
         'Locations are TBD each week and will be sent out well in advance.'),
        ('What if my child has no running experience?',
         'All experience levels are welcome and encouraged to participate. Training throughout the summer will be tailored '
         'to your athlete&rsquo;s running ability. The Jordan XC Clinic has coached dozens of athletes with little running '
         'experience, some now running at the varsity level.'),
    ]),
    ('cost', 'Cost &amp; registration', 'What it costs, what&rsquo;s included, and how to sign up.', [
        ('How much does it cost, and what&rsquo;s included?',
         '$425 per athlete for the whole summer. That includes 19 coached sessions, the Jordan XC Clinic app, educational '
         'lessons on nutrition, pacing and race strategy with featured guest speakers, time trial tracking, a clinic T-shirt '
         'and welcome packet, exclusive sponsor discounts and giveaways, and a weekly newsletter.'),
        ('How do I register?',
         'Registration is on our <a href="/store">registration page</a>. Registering more than one runner? Complete a '
         'separate registration for each.'),
        ('Is there a refund policy?',
         'Refunds are not available after 90 days of your purchase or after the first official day of the clinic if it is '
         'within 90 days of your purchase. We want to make sure every family feels confident before registering, so please '
         'don&rsquo;t hesitate to reach out with any questions beforehand. If your athlete misses sessions, their weekly '
         'training plan we provide ensures they stay on track.'),
    ]),
    ('training', 'Training days', 'What a summer with the clinic looks like.', [
        ('Will you track my athlete&rsquo;s improvement and time progression over the summer?',
         'Yes! We will have a time trial at the second session and the last session which will mark their improvement. '
         'All parents/guardians are invited to come watch their athletes show off their improvement!'),
        ('What should my athlete bring?',
         'For each in-person session, your athlete needs to bring a bottle of water, reliable running shoes and a no-quit '
         'attitude. It is also recommended they have a running watch with GPS or a timer.'),
        ('What happens if my athlete misses a training session?',
         'While I will be sorry to miss your athlete, I will provide the weekly training plan for your convenience and your '
         'athlete can run that specific day&rsquo;s workout on their own. I understand that summer conflicts arise so my '
         'training program is designed for a few missed sessions. However, makeups can be scheduled for the two time trials '
         'if your athlete missed the scheduled date.'),
        ('Are parents allowed to stay and watch?',
         'Parents are always welcome to see their athlete in action. On the easy run days, it will be hard to watch as they '
         'run down the trails, but it will be easy to watch during the interval workout days and time trial days.'),
    ]),
    ('safety', 'Safety', 'Where we run, and how we keep athletes safe.', [
        ('Are your running routes safe?',
         'Our two meeting locations for our 3&ndash;5 mile runs will be at Lakeshore Trail by the Homewood Soccer Park and '
         'Veterans Park in Hoover, near Spain Park High School. Lakeshore is a well marked and very popular 5-mile trail away '
         'from all traffic. Veterans Park is a real cross country race course for middle school, high school and Division I '
         'college athletes that is also well marked with a wooded area and away from all traffic. Your athlete will race this '
         'course in the upcoming season. On our interval days on the track, we will meet at the Spain Park, Vestavia Hills, '
         'or Homewood track.'),
        ('How do you address safety concerns?',
         'While there has never been an emergency situation, your athlete&rsquo;s safety is the Jordan XC Clinic&rsquo;s '
         'number 1 priority. During hot summer days, we will make sure to take extra water breaks. We reschedule practice '
         'with any threat of bad weather. It is important to let the coaches know if your athlete has asthma and where they '
         f'keep their inhaler. For any other concerns, please contact Will directly at <a href="{TEL}">{PHONE}</a>.'),
        ('What happens when there is bad weather?',
         'The coaches will always be monitoring any threats of bad weather. If it is just light rain, we will still practice '
         'as usual. If there will be bad weather, that session will be moved to another day in the week.'),
    ]),
    ('coaches', 'The coaches', 'Who leads the clinic, and coaching beyond the summer.', [
        ('What are your qualifications for training runners?',
         'I consider myself a very experienced and dedicated runner. I have been coached by the best coaches in the state and '
         'hope to use that education to teach your athlete. I am a 4 year varsity cross country runner. I am also running DI '
         'cross country and track at Samford University. Lastly, I have directed my clinic for the past 5 summers. It has '
         'been very successful and I received many positive comments on it from parents and athletes. '
         '<a href="/birmingham-running-coach">More about Will, your Birmingham running coach</a>'),
        ('Is this training program approved by my athlete&rsquo;s coach?',
         'Yes! The clinic has been endorsed and encouraged by Coach Campbell from Pizitz and Coach Aiken from Liberty Park. '
         'Athletes from all schools are still welcome and encouraged to participate! Will has coached athletes from numerous '
         'metro area schools including Bumpus, Chelsea, Mountain Brook, Homewood, Altamont, and Indian Springs.'),
        ('Do you offer 1-on-1 coaching?',
         'Yes. Our 1-on-1 online coaching gives middle and high school runners a training plan written just for them, race '
         'strategy and analysis, athlete mentorship, and nutritional guidance, all in the Jordan XC Clinic app. '
         '<a href="/private-coaching">See private coaching</a>'),
    ]),
]

CSS = r"""
.page-section:has(#jx-faq){padding:0!important;min-height:0!important}
.page-section:has(#jx-faq) .section-background{display:none!important}
.page-section:has(#jx-faq) .content-wrapper{padding:0!important;max-width:none!important}
.page-section:has(#jx-faq) .content-wrapper,.page-section:has(#jx-faq) .content,.page-section:has(#jx-faq) .fluid-engine,.fe-block:has(#jx-faq),.sqs-block:has(#jx-faq),.sqs-block-content:has(#jx-faq){overflow:visible!important;padding:0!important}
.fe-block:has(#jx-faq){grid-area:1/1/-1/-1!important}
body{overflow-x:clip}
html:has(#jx-faq){scroll-behavior:smooth}

#jx-faq{--red:#c9102e;--navy:#0b1f4d;--ink:#0b1a3a;--muted:#4a5878;--line:#dbe2ef;--head:var(--header-height,0px);--pad:clamp(22px,5vw,64px);--f:'Epilogue','Helvetica Neue',Arial,sans-serif;--d:'Anton','Oswald',Impact,sans-serif;--ease:cubic-bezier(.22,.8,.24,1);position:relative;width:100vw;margin-left:calc(50% - 50vw);overflow-x:clip;background:#eef2f9;color:var(--ink);font-family:var(--f);text-align:left;-webkit-font-smoothing:antialiased}
#jx-faq *,#jx-faq *::before,#jx-faq *::after{box-sizing:border-box}
#jx-faq h1,#jx-faq h2,#jx-faq p,#jx-faq ul,#jx-faq li,#jx-faq dl,#jx-faq dt,#jx-faq dd,#jx-faq label{margin:0!important;padding:0;list-style:none!important;letter-spacing:normal;text-transform:none}
#jx-faq a{text-decoration:none!important}
#jx-faq .jf-wrap{width:min(1140px,100%);margin:0 auto}

/* Top of the page */
#jx-faq .jf-hero{position:relative;isolation:isolate;padding:calc(var(--head) + clamp(36px,6vw,88px)) var(--pad) clamp(48px,6vw,84px);color:#f5f7fb;background:radial-gradient(55% 90% at 85% 20%,#1a428f 0%,rgba(17,47,112,.5) 40%,rgba(6,20,54,0) 74%),radial-gradient(40% 70% at 0% 100%,rgba(201,16,46,.16),rgba(201,16,46,0) 70%),linear-gradient(180deg,#071739 0%,#050f29 70%,#030a1d 100%)}
#jx-faq .jf-kicker{display:inline-flex;align-items:center;gap:10px;margin-bottom:22px!important;padding:7px 14px 7px 10px;border:1px solid rgba(255,255,255,.16);border-radius:999px;background:rgba(255,255,255,.06);font-family:var(--f)!important;font-size:13px!important;font-weight:700!important;line-height:1.2!important;letter-spacing:.12em!important;text-transform:uppercase!important;color:#fff!important}
#jx-faq .jf-dot{flex:none;width:8px;height:8px;border-radius:50%;background:var(--red);box-shadow:0 0 0 4px rgba(201,16,46,.25)}
#jx-faq h1.jf-title{font-family:var(--d)!important;font-weight:400!important;font-size:clamp(48px,7.4vw,108px)!important;line-height:.95!important;letter-spacing:.005em!important;text-transform:uppercase!important;color:#fff!important;text-wrap:balance}
#jx-faq .jf-title span{color:transparent!important;background:linear-gradient(100deg,#ff4d63 0%,var(--red) 50%,#e8334f 100%);-webkit-background-clip:text;background-clip:text}
#jx-faq .jf-lede{max-width:560px;margin-top:22px!important;font-family:var(--f)!important;font-size:clamp(16px,1.3vw,19px)!important;line-height:1.6!important;color:rgba(225,232,246,.74)!important}
#jx-faq .jf-facts{display:grid;grid-template-columns:repeat(4,auto);justify-content:start;gap:16px 44px;margin-top:clamp(30px,3.5vw,48px)!important}
#jx-faq .jf-facts>div{display:flex;flex-direction:column-reverse;justify-content:flex-end;gap:6px;padding-left:16px;border-left:2px solid rgba(255,255,255,.18)}
#jx-faq .jf-facts>div:first-child{border-left-color:var(--red)}
#jx-faq .jf-facts dd{font-family:var(--d)!important;font-size:clamp(24px,2.2vw,32px)!important;line-height:1!important;color:#fff!important}
#jx-faq .jf-facts dt{font-family:var(--f)!important;font-size:12px!important;font-weight:700!important;line-height:1.3!important;letter-spacing:.1em!important;text-transform:uppercase!important;color:rgba(225,232,246,.7)!important}
#jx-faq .jf-jump{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:clamp(28px,3vw,44px)}
#jx-faq .jf-jump a{display:inline-flex;align-items:center;min-height:40px;padding:0 16px;border:1px solid rgba(255,255,255,.18);border-radius:999px;background:rgba(255,255,255,.06);font-family:var(--f)!important;font-size:14px!important;font-weight:700!important;color:#fff!important;transition:background-color .2s,color .2s,border-color .2s,transform .2s}
#jx-faq .jf-jump a:hover{background:#fff;border-color:#fff;color:var(--navy)!important;transform:translateY(-1px)}

/* Question groups */
#jx-faq .jf-body{padding:clamp(12px,3vh,32px) var(--pad) clamp(56px,9vh,104px)}
#jx-faq .jf-group:first-child{border-top:0}
#jx-faq .jf-group{display:grid;grid-template-columns:minmax(220px,300px) 1fr;gap:clamp(24px,5vw,72px);padding:clamp(36px,6vh,60px) 0;border-top:1px solid var(--line);scroll-margin-top:16px}
#jx-faq .jf-gh{position:sticky;top:24px;align-self:start}
#jx-faq .jf-n{display:block;margin-bottom:10px;font-family:var(--f);font-size:13px;font-weight:700;letter-spacing:.16em;color:var(--red)}
#jx-faq .jf-gh h2{font-family:var(--d)!important;font-weight:400!important;font-size:clamp(30px,3vw,42px)!important;line-height:1!important;letter-spacing:.005em!important;text-transform:uppercase!important;color:var(--navy)!important}
#jx-faq .jf-gh p{margin-top:12px!important;font-family:var(--f)!important;font-size:15px!important;line-height:1.55!important;color:var(--muted)!important}
#jx-faq .jf-list{display:grid;gap:12px}

/* One question. The checkbox remembers open or closed; the answer slides between 0 and its own height. */
#jx-faq .jf-item{position:relative;border:1px solid var(--line);border-radius:18px;background:#fff;box-shadow:0 1px 2px rgba(11,31,77,.04);transition:border-color .35s,box-shadow .35s}
#jx-faq .jf-item:hover{border-color:rgba(11,31,77,.2)}
#jx-faq .jf-item:has(.jf-t:checked){border-color:rgba(11,31,77,.16);box-shadow:0 22px 44px -30px rgba(11,31,77,.5)}
#jx-faq .jf-t{position:absolute;top:0;left:0;width:1px;height:1px;margin:0;opacity:0;pointer-events:none;appearance:none;-webkit-appearance:none}
#jx-faq label.jf-q{display:flex;align-items:center;justify-content:space-between;gap:18px;padding:20px 20px 20px 24px;cursor:pointer;font-family:var(--f)!important;font-size:clamp(16px,1.25vw,18px)!important;font-weight:700!important;line-height:1.4!important;color:var(--ink)!important;-webkit-tap-highlight-color:transparent;-webkit-user-select:none;user-select:none}
#jx-faq .jf-t:focus-visible+label.jf-q{outline:3px solid rgba(201,16,46,.45);outline-offset:-3px;border-radius:18px}
#jx-faq .jf-i{position:relative;flex:none;width:34px;height:34px;border-radius:50%;background:#eef2f9;transition:background-color .35s,transform .45s var(--ease)}
#jx-faq .jf-i::before,#jx-faq .jf-i::after{content:'';position:absolute;left:50%;top:50%;width:12px;height:2px;margin:-1px 0 0 -6px;border-radius:2px;background:var(--navy);transition:transform .45s var(--ease),background-color .35s}
#jx-faq .jf-i::after{transform:rotate(90deg)}
#jx-faq label.jf-q:hover .jf-i{background:#e1e8f4}
#jx-faq .jf-t:checked+label.jf-q .jf-i{background:var(--red);transform:rotate(180deg)}
#jx-faq .jf-t:checked+label.jf-q .jf-i::before,#jx-faq .jf-t:checked+label.jf-q .jf-i::after{background:#fff}
#jx-faq .jf-t:checked+label.jf-q .jf-i::after{transform:rotate(0deg)}
#jx-faq .jf-a{display:grid;grid-template-rows:0fr;visibility:hidden;transition:grid-template-rows .45s var(--ease),visibility 0s linear .45s}
#jx-faq .jf-a>div{min-height:0;overflow:hidden}
#jx-faq .jf-a p{padding:0 72px 22px 24px!important;font-family:var(--f)!important;font-size:16px!important;line-height:1.65!important;color:var(--muted)!important;opacity:0;transform:translateY(-6px);transition:opacity .25s ease,transform .45s var(--ease)}
#jx-faq .jf-t:checked~.jf-a{grid-template-rows:1fr;visibility:visible;transition:grid-template-rows .45s var(--ease),visibility 0s}
#jx-faq .jf-t:checked~.jf-a p{opacity:1;transform:none;transition:opacity .35s ease .08s,transform .45s var(--ease)}
#jx-faq .jf-a a{font-weight:700;color:var(--red)!important;border-bottom:1.5px solid rgba(201,16,46,.35);transition:border-color .2s}
#jx-faq .jf-a a:hover{border-bottom-color:var(--red)}

/* Last call */
#jx-faq .jf-cta{position:relative;isolation:isolate;overflow:hidden;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:28px 40px;margin-top:clamp(24px,4vh,40px);padding:clamp(32px,5vw,56px);border-radius:28px;color:#fff;background:radial-gradient(60% 120% at 90% 0%,#1a428f 0%,rgba(17,47,112,0) 70%),linear-gradient(160deg,#0b1f4d 0%,#071739 60%,#050f29 100%);box-shadow:0 40px 80px -48px rgba(5,15,41,.8)}
#jx-faq .jf-cta h2{font-family:var(--d)!important;font-weight:400!important;font-size:clamp(34px,4vw,56px)!important;line-height:1!important;text-transform:uppercase!important;color:#fff!important}
#jx-faq .jf-cta p{max-width:460px;margin-top:12px!important;font-family:var(--f)!important;font-size:16px!important;line-height:1.6!important;color:rgba(225,232,246,.8)!important}
#jx-faq .jf-cta p a{color:#fff!important;font-weight:700;border-bottom:1.5px solid rgba(255,255,255,.35)}
#jx-faq .jf-btns{display:flex;flex-wrap:wrap;gap:12px}
#jx-faq .jf-btn{display:inline-flex;align-items:center;gap:10px;min-height:52px;padding:0 26px;border-radius:999px;font-family:var(--f)!important;font-size:16px!important;font-weight:700!important;line-height:1!important;letter-spacing:.02em;transition:transform .2s ease,box-shadow .2s ease,background-color .2s ease}
#jx-faq .jf-btn svg{width:18px;height:18px}
#jx-faq .jf-btn--red{color:#fff!important;background:var(--red);box-shadow:0 10px 30px rgba(201,16,46,.45),inset 0 1px 0 rgba(255,255,255,.25)}
#jx-faq .jf-btn--ghost{color:#fff!important;border:1px solid rgba(255,255,255,.3);background:rgba(255,255,255,.06)}
#jx-faq .jf-btn:hover{transform:translateY(-2px)}
#jx-faq .jf-btn--ghost:hover{background:rgba(255,255,255,.12)}

@media (max-width:900px){
#jx-faq .jf-group{grid-template-columns:1fr;gap:20px}
#jx-faq .jf-gh{position:static}
#jx-faq .jf-facts{grid-template-columns:repeat(2,auto);gap:18px 32px}
}
@media (max-width:767px){
#jx-faq .jf-kicker{border-radius:14px;font-size:12px!important;letter-spacing:.1em!important}
#jx-faq .jf-facts{grid-template-columns:1fr 1fr;gap:18px 20px}
#jx-faq .jf-facts dd{font-size:22px!important;white-space:nowrap}
#jx-faq label.jf-q{padding:18px 16px 18px 18px}
#jx-faq .jf-a p{padding:0 18px 20px!important;font-size:15.5px!important}
#jx-faq .jf-jump a{min-height:38px;padding:0 14px;font-size:13.5px!important}
#jx-faq .jf-btns,#jx-faq .jf-btn{width:100%;justify-content:center}
}
@media (prefers-reduced-motion:reduce){
#jx-faq *,#jx-faq *::before,#jx-faq *::after{transition-duration:0s!important;transition-delay:0s!important}
html:has(#jx-faq){scroll-behavior:auto}
}
"""

ARROW = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 10h11m-4-4 4 4-4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
PHONE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.5 9 3l1.6 4.2-2 1.3a12 12 0 0 0 6.9 6.9l1.3-2L21 15l-.5 2.4A2.5 2.5 0 0 1 18 19.5 15.5 15.5 0 0 1 4.5 6 2.5 2.5 0 0 1 6.6 3.5Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>'


def build():
    groups, n = [], 0
    for gi, (gid, title, blurb, items) in enumerate(GROUPS, 1):
        rows = []
        for q, a in items:
            n += 1
            rows.append(
                f'<li class="jf-item"><input class="jf-t" type="checkbox" id="jf-q{n}">'
                f'<label class="jf-q" for="jf-q{n}">{q}<span class="jf-i" aria-hidden="true"></span></label>'
                f'<div class="jf-a"><div><p>{a}</p></div></div></li>')
        groups.append(
            f'<section class="jf-group" id="jf-{gid}"><div class="jf-gh"><span class="jf-n">{gi:02d}</span>'
            f'<h2>{title}</h2><p>{blurb}</p></div><ul class="jf-list">\n' + '\n'.join(rows) + '\n</ul></section>')
    jump = ''.join(f'<a href="#jf-{gid}">{title}</a>' for gid, title, *_ in GROUPS)
    html = f"""<!-- Jordan XC Clinic FAQ page: the whole page, as one Code block. No scripts. -->
<style>{CSS}</style>
<div id="jx-faq">
<header class="jf-hero"><div class="jf-wrap">
<p class="jf-kicker"><span class="jf-dot"></span>Summer cross country camp &middot; Birmingham, AL</p>
<h1 class="jf-title">Your questions, <span>answered</span></h1>
<p class="jf-lede">Everything parents ask about the Jordan XC Clinic, our 9-week summer cross country camp for middle and high school runners across the Birmingham area.</p>
<dl class="jf-facts">
<div><dt>2027 season</dt><dd>June 2 &ndash; July 30</dd></div>
<div><dt>Wed &amp; Fri mornings</dt><dd>8:30 AM</dd></div>
<div><dt>Coached summer sessions</dt><dd>19</dd></div>
<div><dt>Per athlete, all summer</dt><dd>$425</dd></div>
</dl>
<nav class="jf-jump" aria-label="Question topics">{jump}</nav>
</div></header>
<div class="jf-body"><div class="jf-wrap">
{chr(10).join(groups)}
<div class="jf-cta"><div><h2>Still have a question?</h2><p>Call or text Will at <a href="{TEL}">{PHONE}</a>, or email <a href="mailto:{EMAIL}">{EMAIL}</a>.</p></div>
<div class="jf-btns"><a class="jf-btn jf-btn--red" href="/store">Register for 2027 {ARROW}</a><a class="jf-btn jf-btn--ghost" href="{TEL}">{PHONE_ICON} Call or text Will</a></div></div>
</div></div>
</div>
"""
    OUT.write_text(html)
    print(OUT, len(html), 'characters,', n, 'questions')


if __name__ == '__main__':
    build()
