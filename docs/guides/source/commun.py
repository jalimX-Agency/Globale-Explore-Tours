# (img, [ (x%,y%) ...])
def shot(n,pts=(),cls='',mm=0):
    """mm : ne montrer que le haut de l'image, sur cette hauteur. Les points restent en % de l'image entière."""
    k=108.8/mm if mm else 1
    d=''.join(f'<b style="left:{x}%;top:{y*k:.1f}%">{i}</b>' for i,(x,y) in enumerate(pts,1))
    return f'<figure class="{cls}"{f" style=height:{mm}mm;overflow:hidden" if mm else ""}><img src="../../../X/{n}.jpg" alt="">{d}</figure>'
def page(num,title,lead,*body): return f'<section class="page" id="s{num}"><h2><span>{num}</span>{title}</h2><p class="lead">{lead}</p>'+''.join(body)+f'</section>'
def steps(*s): return '<ol class="steps">'+''.join(f'<li>{x}</li>' for x in s)+'</ol>'
def note(t): return f'<p class="note">{t}</p>'
def start(titre,nom,lead,T): return '<!doctype html><html lang="fr"><meta charset="utf-8"><title>'+titre+', CRM Globale Explore Tours</title><link rel="stylesheet" href="fonts.css"><link rel="stylesheet" href="guide.css"><body><section class="page cover"><img class="logo" src="logo.png" alt="Globale Explore Tours"><div><h1>'+nom+'</h1><p class="lead">'+lead+'</p></div><ol class="toc">'+''.join(f'<li><a href="#s{i}"><span>{i}</span><strong>{a}</strong><em>{b}</em></a></li>' for i,(a,b) in enumerate(T,1))+'</ol><p class="small">Version de janvier 2027. Les personnes et les montants des images sont inventés.</p></section>'
def save(H):
    import pathlib
    H=H.replace('« ','«\u00a0').replace(' »','\u00a0»').replace('../../../X/',(pathlib.Path(__file__).resolve().parent.parent/'images').as_uri()+'/')
    open('guide.html','w',encoding='utf8').write(H)
