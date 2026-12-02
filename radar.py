"""
Radar de Apartamentos — Águas Claras
====================================
Procura anúncios novos de aluguel no DF Imóveis, OLX e QuintoAndar,
aplica os critérios do config.json, avisa no WhatsApp e atualiza o site.

Uso:
    python radar.py              # execução normal
    python radar.py --sem-aviso  # roda tudo, mas não manda WhatsApp
    python radar.py --teste-whatsapp  # só manda uma mensagem de teste

Variáveis de ambiente (segredos):
    CALLMEBOT_PHONE   seu número com DDI, ex.: 5561999998888
    CALLMEBOT_APIKEY  a chave que o CallMeBot te mandou
"""

from __future__ import annotations

import json
import os
import random
import re
import sys
import time
import unicodedata
import urllib.parse
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
EXTRACTORS = ROOT / "extractors"
DATA_FILE = ROOT / "docs" / "data" / "listings.json"
IMG_DIR = ROOT / "docs" / "img"
IMGS_PER_LISTING = 6
CONFIG_FILE = ROOT / "config.json"

SOURCE_NAMES = {"dfimoveis": "DF Imóveis", "olx": "OLX", "quintoandar": "QuintoAndar",
                "zap": "ZAP Imóveis", "chavesnamao": "Chaves na Mão"}
BLOCK_MARKERS = ("just a moment", "attention required", "access denied", "verifique se você é humano",
                 "acesso negado", "um momento")

BRT = timezone(timedelta(hours=-3))


# ----------------------------------------------------------------------------- utilidades

def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def log(msg: str) -> None:
    print(f"[{datetime.now(BRT).strftime('%H:%M:%S')}] {msg}", flush=True)


def norm(s: str | None) -> str:
    s = unicodedata.normalize("NFKD", s or "")
    return "".join(c for c in s if not unicodedata.combining(c)).lower().strip()


def brl(v: int | float | None) -> str:
    if v is None:
        return "?"
    return "R$ " + f"{int(round(v)):,}".replace(",", ".")


def load_js(name: str) -> str:
    """Lê o extrator e tira os comentários do topo (o Playwright espera só a função)."""
    lines = (EXTRACTORS / name).read_text(encoding="utf-8").splitlines()
    while lines and (not lines[0].strip() or lines[0].lstrip().startswith("//")):
        lines.pop(0)
    return "\n".join(lines)


def load_config() -> dict:
    return json.loads(CONFIG_FILE.read_text(encoding="utf-8"))


def load_state() -> dict:
    if DATA_FILE.exists():
        try:
            return json.loads(DATA_FILE.read_text(encoding="utf-8"))
        except json.JSONDecodeError:
            log("listings.json corrompido — começando do zero")
    return {"listings": [], "seen": {}, "sources": {}, "updated_at": None, "seeded": False}


def save_state(state: dict) -> None:
    DATA_FILE.parent.mkdir(parents=True, exist_ok=True)
    tmp = DATA_FILE.with_suffix(".tmp")
    tmp.write_text(json.dumps(state, ensure_ascii=False, indent=1), encoding="utf-8")
    tmp.replace(DATA_FILE)


# ----------------------------------------------------------------------------- regras de preço

CONDO_RE = re.compile(r"(?:condom[ií]nio|taxa\s+condominial)(?:(?!aluguel|loca)[^\n.]){0,25}?R\$\s*([\d.]+)",
                      re.IGNORECASE)


def condo_from_text(text: str | None) -> int | None:
    """Quando o campo de condomínio está vazio, tenta achar 'Condomínio: R$ 450' na descrição."""
    if not text:
        return None
    m = CONDO_RE.search(text)
    if not m:
        return None
    value = int(m.group(1).replace(".", "") or 0)
    return value if 50 <= value <= 3000 else None


def classify(item: dict, cfg: dict) -> dict | None:
    """Decide se o anúncio entra e com qual nível. IPTU é sempre ignorado.

    Retorna None (descarta) ou {"tier": "ok"|"atencao", "total": int, "notes": [...]}
    """
    ideal = cfg["orcamento_ideal"]
    limite = cfg["orcamento_limite"]
    rent = item.get("rent")
    condo = item.get("condo")
    notes: list[str] = []

    if not rent or rent < 300:  # sem preço ou preço estranho (ex.: anúncio de venda)
        return None
    if rent > limite:
        return None

    condo_known = condo is not None and condo > 0
    if not condo_known:
        guessed = condo_from_text(item.get("description"))
        if guessed:
            item["condo"] = condo = guessed
            condo_known = True
            notes.append(f"Condomínio ({brl(guessed)}) lido da descrição do anúncio — vale confirmar.")
    if not condo_known:
        total = rent
        tier = "atencao"
        notes.append("Condomínio não informado no anúncio — confirme o valor antes.")
        if rent > ideal:
            notes.append(f"Só o aluguel já é {brl(rent)}, acima do ideal de {brl(ideal)}.")
    else:
        total = rent + condo
        if item.get("condo_includes_iptu"):
            # QuintoAndar mostra condomínio + IPTU num valor só
            if total > limite + cfg.get("margem_quintoandar", 200):
                return None
            notes.append(f"O QuintoAndar soma condomínio + IPTU ({brl(condo)}). "
                         "Sem o IPTU, o total real é um pouco menor.")
            if total > limite:
                tier = "atencao"
                notes.append(f"Com IPTU dá {brl(total)}; confira se sem o IPTU fica até {brl(limite)}.")
            elif total > ideal:
                tier = "atencao"
            else:
                tier = "ok"
        else:
            if total > limite:
                return None
            tier = "ok" if total <= ideal else "atencao"
        if tier == "atencao" and ideal < total <= limite:
            notes.append(f"Total {brl(total)}: acima do ideal ({brl(ideal)}), "
                         f"mas dentro do limite de {brl(limite)}.")

    # filtros opcionais
    for key, field, label in (("quartos_minimo", "bedrooms", "quartos"),
                              ("vagas_minimo", "parking", "vagas"),
                              ("area_minima", "area", "m²")):
        minimo = cfg.get(key)
        val = item.get(field)
        if minimo is not None and val is not None and val < minimo:
            return None
        if minimo is not None and val is None:
            notes.append(f"Anúncio não informa {label}.")
            tier = "atencao"

    return {"tier": tier, "total": total, "notes": notes}


def in_area(item: dict, cfg: dict) -> bool:
    text = norm(" ".join([item.get("neighborhood") or "", item.get("address") or "",
                          item.get("title") or ""]))
    if any(norm(b) in text for b in cfg.get("bairros_excluidos", [])):
        return False
    hood = " ".join(norm(item.get(k) or "") for k in ("neighborhood", "address", "region"))
    return any(norm(b) in hood for b in cfg.get("bairros_aceitos", []))


# ----------------------------------------------------------------------------- navegador

class Browser:
    def __init__(self):
        from playwright.sync_api import sync_playwright
        self._pw = sync_playwright().start()
        # Navegador comum, sem truques para esconder que é automatizado: se um site
        # decidir bloquear robôs, o radar respeita e mostra a fonte como bloqueada.
        args = ["--no-sandbox"]
        try:
            self.browser = self._pw.chromium.launch(channel="chrome", headless=True, args=args)
        except Exception:
            self.browser = self._pw.chromium.launch(headless=True, args=args)
        self.ctx = self.browser.new_context(
            locale="pt-BR",
            timezone_id="America/Sao_Paulo",
            viewport={"width": 1366, "height": 900},
        )
        self.page = self.ctx.new_page()

    def open(self, url: str, wait_selector: str | None = None) -> bool:
        """Abre a página. Retorna False se parecer bloqueada."""
        for tentativa in range(2):
            try:
                self.page.goto(url, wait_until="domcontentloaded", timeout=45000)
                # dá tempo para um eventual desafio do Cloudflare se resolver sozinho
                for _ in range(12):
                    title = norm(self.page.title())
                    if not any(m in title for m in BLOCK_MARKERS):
                        break
                    time.sleep(2.5)
                if wait_selector:
                    try:
                        self.page.wait_for_selector(wait_selector, timeout=12000, state="attached")
                    except Exception:
                        pass
                time.sleep(random.uniform(1.0, 2.2))
                title = norm(self.page.title())
                if any(m in title for m in BLOCK_MARKERS):
                    log(f"  bloqueado (título: {self.page.title()!r})")
                    return False
                return True
            except Exception as e:  # timeout, rede etc.
                log(f"  erro ao abrir ({tentativa + 1}/2): {e.__class__.__name__}: {str(e)[:120]}")
                time.sleep(3)
        return False

    def run(self, js: str):
        return self.page.evaluate(js)

    def close(self):
        try:
            self.browser.close()
        finally:
            self._pw.stop()


# ----------------------------------------------------------------------------- coleta por site

def collect_dfimoveis(br: Browser, cfg: dict, src_cfg: dict) -> tuple[list, str]:
    js = load_js("dfimoveis_list.js")
    items, status = [], "ok"
    for p in range(1, cfg["paginas_por_site"] + 1):
        url = src_cfg["busca"].format(pagina=p)
        log(f"  DF Imóveis página {p}")
        if not br.open(url, "a.imovel-card"):
            status = "bloqueado" if p == 1 else status
            break
        page_items = br.run(js)
        if not page_items:
            if p == 1:
                status = "sem_resultados"
            break
        items.extend(page_items)
    return items, status


def collect_olx(br: Browser, cfg: dict, src_cfg: dict) -> tuple[list, str]:
    js = load_js("olx_list.js")
    items, status = [], "ok"
    for p in range(1, cfg["paginas_por_site"] + 1):
        url = src_cfg["busca"].format(pagina=p)
        log(f"  OLX página {p}")
        if not br.open(url):
            status = "bloqueado" if p == 1 else status
            break
        page_items = br.run(js)
        if not page_items:
            if p == 1:
                status = "sem_resultados"
            break
        items.extend(page_items)
    return items, status


def collect_quintoandar(br: Browser, cfg: dict, src_cfg: dict) -> tuple[list, str]:
    js = load_js("quintoandar_list.js")
    items, status, ok_any = [], "ok", False
    for url in src_cfg["buscas"]:
        log(f"  QuintoAndar {url.rsplit('/', 1)[-1]}")
        if not br.open(url, "#__NEXT_DATA__"):
            continue
        page_items = br.run(js) or []
        ok_any = ok_any or bool(page_items)
        items.extend(page_items)
    if not ok_any:
        status = "bloqueado" if not items else "sem_resultados"
    return items, status


def _collect_single(js_name: str, label: str, wait_selector: str | None):
    def collect(br: Browser, cfg: dict, src_cfg: dict) -> tuple[list, str]:
        js = load_js(js_name)
        items, ok_any, opened = [], False, False
        for url in src_cfg.get("buscas") or [src_cfg["busca"]]:
            log(f"  {label}")
            if not br.open(url, wait_selector):
                continue
            opened = True
            page_items = br.run(js) or []
            ok_any = ok_any or bool(page_items)
            items.extend(page_items)
        status = "ok" if ok_any else ("sem_resultados" if opened else "bloqueado")
        return items, status
    return collect


COLLECTORS = {
    "dfimoveis": collect_dfimoveis,
    "olx": collect_olx,
    "quintoandar": collect_quintoandar,
    "zap": _collect_single("zap_list.js", "ZAP Imóveis", '[data-cy="rp-property-cd"]'),
    "chavesnamao": _collect_single("chavesnamao_list.js", "Chaves na Mão", 'div[id^="rc-"]'),
}


REL_RE = re.compile(r"(\d+)\s*(minuto|hora|dia|semana|m[eê]s)", re.IGNORECASE)
DATE_RE = re.compile(r"(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?(?:\D+(\d{1,2}):(\d{2}))?")


def published_from_text(text: str | None, ref: datetime | None = None) -> str | None:
    """Converte "1 dia", "3 horas" ou "02/12/2026 14:30" (horário de Brasília) em data ISO."""
    if not text:
        return None
    ref = ref or datetime.now(timezone.utc)
    m = REL_RE.search(text)
    if m:
        n, unit = int(m.group(1)), norm(m.group(2))
        delta = {"minuto": timedelta(minutes=n), "hora": timedelta(hours=n), "dia": timedelta(days=n),
                 "semana": timedelta(weeks=n), "mes": timedelta(days=30 * n)}.get(unit)
        return (ref - delta).isoformat(timespec="seconds") if delta else None
    m = DATE_RE.search(text)
    if m:
        d, mo = int(m.group(1)), int(m.group(2))
        y = int(m.group(3)) if m.group(3) else datetime.now(BRT).year
        y = y + 2000 if y < 100 else y
        hh, mm = int(m.group(4) or 12), int(m.group(5) or 0)
        try:
            return datetime(y, mo, d, hh, mm, tzinfo=BRT).astimezone(timezone.utc).isoformat(timespec="seconds")
        except ValueError:
            return None
    return None


def fill_published(item: dict) -> None:
    """Garante published_at em ISO quando o site informou alguma data."""
    if not item.get("published_at") and item.get("published_text"):
        item["published_at"] = published_from_text(item["published_text"])
        item["published_approx"] = bool(REL_RE.search(item["published_text"] or ""))


def enrich(br: Browser, item: dict) -> None:
    """Abre o anúncio para pegar o que falta (condomínio no DF Imóveis, descrição e data em todos)."""
    if item["source"] == "dfimoveis":
        if not br.open(item["url"]):
            return
        d = br.run(load_js("dfimoveis_detail.js")) or {}
        for k in ("condo", "iptu", "bedrooms", "parking"):
            if d.get(k) is not None:
                item[k] = d[k]
        if d.get("description"):
            item["description"] = d["description"]
        if d.get("features"):
            item["features"] = d["features"]
        if d.get("images"):
            item["images"] = d["images"]
        if d.get("published_text"):
            item["published_text"] = d["published_text"]
    else:
        if not br.open(item["url"]):
            return
        d = br.run(load_js("generic_detail.js")) or {}
        if d.get("unavailable"):
            item["unavailable"] = True  # já alugado ou removido: sai do site
            item["detailed"] = True
            return
        if d.get("description"):
            item["description"] = d["description"][:2500]
        if len(d.get("images") or []) > len(item.get("images") or []):
            item["images"] = d["images"][:12]
        if d.get("published_at") and not item.get("published_at"):
            item["published_at"] = d["published_at"]
        if d.get("published_text") and not item.get("published_text"):
            item["published_text"] = d["published_text"]
    item["detailed"] = True
    item["checked_at"] = now_iso()
    fill_published(item)


# ----------------------------------------------------------------------------- fotos

def cache_images(br: Browser, item: dict) -> int:
    """Baixa uma cópia leve das fotos para docs/img, servida junto com o site.

    Assim as fotos sempre carregam, mesmo quando o site de origem recusa fotos
    pedidas de outro endereço (o que quebrava as imagens em alguns celulares).
    Devolve quantas fotos novas foram baixadas.
    """
    from io import BytesIO
    from PIL import Image

    IMG_DIR.mkdir(parents=True, exist_ok=True)
    local, fetched = [], 0
    for i, url in enumerate((item.get("images") or [])[:IMGS_PER_LISTING]):
        name = f"{re.sub(r'[^A-Za-z0-9_-]', '_', item['id'])}-{i}.webp"
        path = IMG_DIR / name
        if not path.exists():
            try:
                resp = br.ctx.request.get(url, timeout=20000)
                ctype = (resp.headers.get("content-type") or "").lower()
                if not resp.ok or not ctype.startswith("image/"):
                    continue
                img = Image.open(BytesIO(resp.body()))
                img = img.convert("RGB")
                img.thumbnail((800, 600))
                img.save(path, "WEBP", quality=68, method=4)
                fetched += 1
            except Exception as e:
                log(f"  foto falhou {item['id']}#{i}: {e.__class__.__name__}")
                continue
        local.append(f"img/{name}")
    item["images_local"] = local
    return fetched


def prune_images(keep_ids: set[str]) -> int:
    """Apaga fotos de anúncios que saíram do site."""
    if not IMG_DIR.exists():
        return 0
    keep = {re.sub(r"[^A-Za-z0-9_-]", "_", i) for i in keep_ids}
    removed = 0
    for f in IMG_DIR.glob("*.webp"):
        if f.stem.rsplit("-", 1)[0] not in keep:
            f.unlink()
            removed += 1
    return removed


# ----------------------------------------------------------------------------- WhatsApp

def whatsapp_recipients() -> list[tuple[str, str, str]]:
    """Lista (nome, telefone, apikey) de quem recebe os avisos.

    Cada número cadastrado pelo site vira um segredo do GitHub WHATSAPP_1 … WHATSAPP_5
    com o valor "telefone:apikey"; o workflow repassa esses cinco como variáveis de ambiente.
    Os segredos antigos CALLMEBOT_PHONE / CALLMEBOT_APIKEY continuam valendo.
    """
    found: list[tuple[str, str, str]] = []
    for name, value in sorted(os.environ.items()):
        if not re.fullmatch(r"WHATSAPP_\d", name) or ":" not in str(value):
            continue
        phone, key = str(value).split(":", 1)
        phone = re.sub(r"\D", "", phone)
        if phone and key.strip():
            found.append((name[len("WHATSAPP_"):], phone, key.strip()))
    legacy_phone = re.sub(r"\D", "", os.environ.get("CALLMEBOT_PHONE", ""))
    legacy_key = os.environ.get("CALLMEBOT_APIKEY", "").strip()
    if legacy_phone and legacy_key and all(p != legacy_phone for _, p, _ in found):
        found.append(("principal", legacy_phone, legacy_key))
    return found


def send_whatsapp(text: str) -> bool:
    recipients = whatsapp_recipients()
    if not recipients:
        log("Nenhum WhatsApp cadastrado — mensagem que seria enviada:")
        print(text)
        return False
    any_ok = False
    for name, phone, key in recipients:
        url = "https://api.callmebot.com/whatsapp.php?" + urllib.parse.urlencode(
            {"phone": phone, "text": text, "apikey": key})
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                body = r.read().decode("utf-8", "ignore")
                status = r.status
            ok = status == 200 and "error" not in body.lower()
            log(f"WhatsApp para {name} (final {phone[-4:]}): " + ("enviado" if ok else f"resposta {body[:160]}"))
            any_ok = any_ok or ok
        except Exception as e:
            log(f"Falha ao enviar WhatsApp para {name} (final {phone[-4:]}): {e}")
        time.sleep(2)  # o CallMeBot não gosta de rajadas
    return any_ok


def build_message(new_items: list[dict], cfg: dict) -> str:
    by_src: dict[str, int] = {}
    for it in new_items:
        by_src[it["source"]] = by_src.get(it["source"], 0) + 1
    resumo = ", ".join(f"{n} no {SOURCE_NAMES[s]}" for s, n in by_src.items())
    n = len(new_items)
    lines = [f"🏠 *{n} {'novo anúncio' if n == 1 else 'novos anúncios'}* em Águas Claras ({resumo})", ""]
    for it in new_items[:6]:
        icon = "✅" if it["tier"] == "ok" else "⚠️"
        bits = [f"{icon} *{brl(it['total'])}*"]
        if it.get("condo"):
            bits.append(f"({brl(it['rent'])} + cond. {brl(it['condo'])})")
        lines.append(" ".join(bits))
        desc = []
        if it.get("bedrooms") is not None:
            desc.append(f"{it['bedrooms']} qto")
        if it.get("area"):
            desc.append(f"{it['area']} m²")
        desc.append(SOURCE_NAMES[it["source"]])
        hood = (it.get("neighborhood") or "").strip()
        if hood:
            desc.append(hood[:40])
        lines.append("   " + " · ".join(desc))
        if it["tier"] != "ok" and it.get("notes"):
            lines.append("   _" + it["notes"][0] + "_")
    if n > 6:
        lines.append(f"…e mais {n - 6}.")
    lines += ["", f"👉 Ver todos: {cfg['url_do_site']}"]
    return "\n".join(lines)


# ----------------------------------------------------------------------------- principal

def main() -> int:
    args = set(sys.argv[1:])
    cfg = load_config()

    if "--teste-whatsapp" in args:
        ok = send_whatsapp("🏠 Teste do Radar de Apartamentos: se você recebeu isto, as notificações estão funcionando!")
        return 0 if ok else 1

    notify = "--sem-aviso" not in args
    state = load_state()
    seen: dict = state.setdefault("seen", {})
    sources: dict = state.setdefault("sources", {})
    for key in list(sources):  # tira do site o status de fontes desligadas no config
        if not cfg["fontes"].get(key, {}).get("ativo"):
            del sources[key]
    first_run = not state.get("seeded")
    run_at = now_iso()

    br = Browser()
    new_found: list[dict] = []
    # na primeira execução abrimos mais anúncios para o site já começar cheio
    details_budget = cfg["detalhes_por_execucao"] * (3 if first_run else 1)
    try:
        for key, collector in COLLECTORS.items():
            src_cfg = cfg["fontes"].get(key, {})
            if not src_cfg.get("ativo"):
                continue
            log(f"Buscando no {SOURCE_NAMES[key]}…")
            try:
                raw, status = collector(br, cfg, src_cfg)
            except Exception as e:
                raw, status = [], "erro"
                log(f"  erro inesperado: {e.__class__.__name__}: {e}")

            candidates = [it for it in raw if in_area(it, cfg)]
            fresh = [it for it in candidates if it["id"] not in seen]
            log(f"  {len(raw)} lidos, {len(candidates)} em Águas Claras, {len(fresh)} nunca vistos")

            for it in fresh:
                # Pré-filtro barato antes de abrir o anúncio
                if not it.get("rent") or it["rent"] > cfg["orcamento_limite"]:
                    seen[it["id"]] = run_at
                    continue

                if key == "dfimoveis":
                    # o condomínio só aparece dentro do anúncio: precisa abrir antes de decidir
                    if details_budget <= 0:
                        if first_run:
                            seen[it["id"]] = run_at  # na 1ª vez, o excedente vira "já visto"
                        continue  # nas próximas, fica para a próxima execução
                    details_budget -= 1
                    try:
                        enrich(br, it)
                    except Exception as e:
                        log(f"  detalhe falhou {it['id']}: {e}")
                    seen[it["id"]] = run_at
                    verdict = classify(it, cfg)
                else:
                    # OLX e QuintoAndar já trazem o condomínio na lista
                    seen[it["id"]] = run_at
                    verdict = classify(it, cfg)
                    if verdict and not first_run and details_budget > 0:
                        details_budget -= 1
                        try:
                            enrich(br, it)  # busca a descrição completa
                        except Exception as e:
                            log(f"  detalhe falhou {it['id']}: {e}")
                        # a descrição pode revelar o condomínio que faltava
                        verdict = classify(it, cfg)

                if not verdict:
                    continue
                it.update(verdict)
                it["first_seen"] = run_at
                it["last_seen"] = run_at
                it["source_name"] = SOURCE_NAMES[key]
                new_found.append(it)

            # atualiza "visto por último" de quem continua no ar
            still_ids = {it["id"] for it in candidates}
            for old in state["listings"]:
                if old["id"] in still_ids:
                    old["last_seen"] = run_at

            prev = sources.get(key, {})
            fails = 0 if status == "ok" else prev.get("fails", 0) + 1
            sources[key] = {
                "name": SOURCE_NAMES[key], "status": status, "checked_at": run_at,
                "last_ok": run_at if status == "ok" else prev.get("last_ok"),
                "fails": fails, "read": len(raw), "in_area": len(candidates),
                "alerted": prev.get("alerted", False) if fails else False,
            }

        # Revisita anúncios já no site, alguns por vez: completa data/descrição dos antigos
        # e descobre os que já foram alugados. Cada anúncio é revisto no máximo 1x por dia.
        day_ago = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
        recheck = sorted(
            (x for x in state["listings"]
             if x["source"] != "dfimoveis" and cfg["fontes"].get(x["source"], {}).get("ativo")
             and (x.get("checked_at") or "") < day_ago),
            key=lambda x: (x.get("checked_at") or "", x.get("published_at") is not None))
        for old in recheck[:max(0, min(12, details_budget))]:
            try:
                enrich(br, old)
            except Exception as e:
                log(f"  revisão falhou {old['id']}: {e}")
            old["checked_at"] = run_at
        for it in new_found:
            fill_published(it)

        # Cópias locais das fotos (novos primeiro); no máximo ~150 downloads por execução
        downloaded = 0
        for it in new_found + state["listings"]:
            if it.get("unavailable") or downloaded >= 150:
                continue
            downloaded += cache_images(br, it)
        if downloaded:
            log(f"{downloaded} fotos novas guardadas no site")
    finally:
        br.close()

    # junta, remove antigos e salva
    cutoff = (datetime.now(timezone.utc) - timedelta(days=cfg["dias_para_manter"])).isoformat()
    gone = [x for x in state["listings"] + new_found if x.get("unavailable")]
    if gone:
        log(f"{len(gone)} anúncios saíram do ar (alugados ou removidos) e foram tirados do site")
    new_found = [x for x in new_found if not x.get("unavailable")]
    state["listings"] = new_found + [x for x in state["listings"]
                                     if x.get("last_seen", "") >= cutoff and not x.get("unavailable")]
    pruned = prune_images({x["id"] for x in state["listings"]})
    if pruned:
        log(f"{pruned} fotos de anúncios antigos apagadas")
    state["listings"].sort(key=lambda x: x.get("first_seen", ""), reverse=True)
    old_seen_cut = (datetime.now(timezone.utc) - timedelta(days=90)).isoformat()
    state["seen"] = {k: v for k, v in seen.items() if v >= old_seen_cut}
    state["updated_at"] = run_at
    state["seeded"] = True
    state["config"] = {"ideal": cfg["orcamento_ideal"], "limite": cfg["orcamento_limite"]}
    save_state(state)
    log(f"{len(new_found)} anúncios novos dentro dos critérios. Total no site: {len(state['listings'])}")

    # avisos
    if notify:
        if first_run:
            send_whatsapp(f"🏠 Radar de Apartamentos ligado! Já encontrei {len(state['listings'])} anúncios "
                          f"em Águas Claras dentro do orçamento. A partir de agora te aviso só dos novos.\n\n"
                          f"👉 {cfg['url_do_site']}")
        elif new_found:
            send_whatsapp(build_message(new_found, cfg))

        for key, s in sources.items():
            if s["fails"] >= 4 and not s.get("alerted"):
                send_whatsapp(f"⚠️ Radar: o {s['name']} está falhando há {s['fails']} buscas seguidas "
                              f"(status: {s['status']}). Os outros sites continuam sendo monitorados.")
                s["alerted"] = True
                save_state(state)
    return 0


if __name__ == "__main__":
    sys.exit(main())
