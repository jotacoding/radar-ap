# Radar de apartamentos · Águas Claras

A cada 15 minutos, um robô na nuvem (gratuito, no GitHub) olha **OLX, QuintoAndar, ZAP Imóveis e
Chaves na Mão** (o DF Imóveis fica desligado porque bloqueia robôs vindos dos servidores do GitHub),
pega os anúncios novos de apartamento para alugar em Águas Claras e aplica a regra:

| Aluguel + condomínio (IPTU ignorado) | O que acontece |
|---|---|
| até **R$ 2.570** | ✅ entra como "Dentro do ideal" e você recebe aviso |
| de R$ 2.571 a **R$ 2.600** | ⚠️ entra como "Atenção", com a observação do porquê |
| acima de R$ 2.600 | descartado |
| condomínio não informado | ⚠️ entra como "Atenção" para você confirmar |

Quando aparece algo novo, chega um **WhatsApp** com o resumo e o link do site, onde estão as fotos,
os valores, a descrição e o botão para abrir o anúncio original.

---

## Como colocar no ar (uns 15 minutos, uma vez só)

### 1. Ative o WhatsApp (CallMeBot, gratuito)
1. Abra **https://www.callmebot.com/blog/free-api-whatsapp-messages/** e veja o número atual do bot.
2. Salve esse número nos seus contatos e mande para ele, pelo WhatsApp:
   `I allow callmebot to send me messages`
3. Em alguns minutos ele responde com a sua **apikey** (um número). Guarde.

### 2. Crie o repositório no GitHub
1. Crie uma conta em **https://github.com** (se ainda não tiver).
2. Clique em **New repository**, nome **`radar-ap`**, marque **Public** e crie.
3. Na página do repositório: **Add file → Upload files** e arraste **todo o conteúdo** desta pasta
   (inclusive a pasta `.github`). Clique em **Commit changes**.
   > Se a pasta `.github` não subir (o Windows esconde pastas com ponto), crie o arquivo
   > pela web: **Add file → Create new file**, nome `.github/workflows/radar.yml`, e cole o conteúdo.

### 3. Guarde os segredos
**Settings → Secrets and variables → Actions → New repository secret**, crie dois:
- `CALLMEBOT_PHONE` → seu número com DDI e DDD, só dígitos. Ex.: `5561999998888`
- `CALLMEBOT_APIKEY` → a apikey que o CallMeBot mandou

### 4. Ligue o site
**Settings → Pages** → em *Branch*, escolha **main** e a pasta **/docs** → **Save**.
O endereço vai ser `https://SEU-USUARIO.github.io/radar-ap/`.

Abra o arquivo **`config.json`** no GitHub (ícone de lápis), troque `SEU-USUARIO` pelo seu usuário em
`url_do_site` e salve.

### 5. Teste
1. Aba **Actions** → se pedir, clique para habilitar os workflows.
2. **Radar de apartamentos → Run workflow**, marque *"Só mandar uma mensagem de teste"* → **Run**.
   Chegou no WhatsApp? Ótimo.
3. Rode de novo **sem** marcar a opção. A primeira execução enche o site com o que já existe e manda
   só uma mensagem "Radar ligado!". Daí em diante, só avisa de anúncios **novos**.

Pronto: ele roda sozinho a cada 15 minutos, mesmo com seu computador desligado.

---

## DF Imóveis, OLX, ZAP e Imóvelweb pelos alertas por e-mail
Esses sites bloqueiam robôs. Para eles, o caminho é o alerta oficial que cada site manda por e-mail,
lido 24 horas por um script na sua conta Google: veja [alertas-email/COMO-INSTALAR.md](alertas-email/COMO-INSTALAR.md).

## O site
- Fotos passam direto na miniatura (deslize no celular, setas no computador).
- No computador, parar o mouse sobre um anúncio mostra custos, observações e características.
- Filtros (total, quartos, vagas, área, setor, site, mobiliado, pet), busca, favoritos e descartar.
  Ficam salvos no aparelho.
- **Configurações** (engrenagem): com um token do GitHub guardado só no aparelho, dá para mudar os
  critérios dos avisos, ligar/desligar sites, adicionar ou remover números de WhatsApp, enviar teste e
  rodar a busca na hora. Cabem até 5 números; cada um vira um segredo criptografado
  `WHATSAPP_1` … `WHATSAPP_5` no repositório.

## Ajustes
Também dá para editar direto o `config.json`:
- `orcamento_ideal` / `orcamento_limite`: os valores da tabela acima.
- `quartos_minimo`, `vagas_minimo`, `area_minima`: use um número ou `null` (tanto faz).
- `bairros_excluidos`: por exemplo `["areal", "arniqueira"]` se não quiser esses setores vizinhos.
- Desligar um site: `"ativo": false`.

## Coisas que você precisa saber
- **QuintoAndar** mostra condomínio e IPTU somados. O radar avisa isso no card. Se a soma passar um
  pouco de R$ 2.600, ele mostra como "Atenção" porque sem o IPTU pode caber.
- **Bloqueios:** OLX e DF Imóveis usam proteção contra robôs (Cloudflare). O radar abre as páginas com um
  navegador de verdade, mas a proteção pode barrar os servidores do GitHub. O topo do site mostra o status de
  cada fonte, e se uma delas falhar 4 vezes seguidas você recebe um aviso no WhatsApp.
  Se isso acontecer sempre, a saída é rodar o radar num computador de casa (veja abaixo).
- O botão **Descartar** no site esconde o anúncio só no seu navegador.

## Rodar num computador (alternativa)
Com Python 3.12 instalado:
```
pip install -r requirements.txt
python -m playwright install chromium
set CALLMEBOT_PHONE=5561999998888
set CALLMEBOT_APIKEY=123456
python radar.py
```
Para repetir automaticamente, agende `python radar.py` no Agendador de Tarefas do Windows a cada 15 minutos.
Nesse modo o WhatsApp funciona igual, mas o site só atualiza se o arquivo `docs/data/listings.json` for
enviado ao GitHub (ou abra `docs/index.html` localmente com um servidor simples:
`python -m http.server -d docs` e acesse http://localhost:8000).
