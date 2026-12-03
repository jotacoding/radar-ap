# DF Imóveis, OLX, ZAP e Imóvelweb no WhatsApp, 24 horas

Esses sites bloqueiam robôs, mas **eles mesmos mandam alertas de anúncios novos por e-mail**.
O script `Codigo.gs` roda de graça na sua conta Google, lê esses e-mails a cada 5 minutos, aplica a
regra de preço (aluguel + condomínio até R$ 2.570; até R$ 2.600 com observação; IPTU fora), avisa no
WhatsApp e coloca o anúncio no site do radar. Ele não acessa os sites dos anúncios, então não é bloqueado.

Leva uns 15 minutos, uma vez só. Use o **Gmail** que vai receber os alertas.

## 1. Crie os alertas nos sites (logado com esse Gmail)
Busca em todos: **Águas Claras, aluguel, apartamento, até R$ 2.600**.
- **DF Imóveis:** faça a busca e clique em **Criar Alerta**.
- **OLX:** faça a busca, clique em **Salvar busca** e ligue as notificações **por e-mail**.
- **ZAP Imóveis:** faça a busca e clique em **Criar alerta** (ou "Salvar busca", com aviso por e-mail).
- **Viva Real** (opcional, mesmo grupo do ZAP): igual ao ZAP.
- **Imóvelweb:** faça a busca e clique em **Criar alerta** (o sininho), com aviso por e-mail.

Se puder, escolha a frequência **imediata**/"assim que houver novidade".

## 2. Instale o script
1. Abra **https://script.google.com** e clique em **Novo projeto**.
2. Apague o que estiver no editor, cole todo o conteúdo de `Codigo.gs` e salve (ícone de disquete).
3. Clique na engrenagem **Configurações do projeto** → **Propriedades do script** → **Adicionar propriedade**:
   - `WHATSAPP` → `5561999998888:APIKEY` (com 55 + DDD). Para mais de um número, separe por vírgula:
     `5561999998888:111111,5561988887777:222222`. A apikey vem do CallMeBot.
   - `GITHUB_TOKEN` → o mesmo token usado nas Configurações do site
     (acesso ao repositório `radar-ap`, com **Contents**, **Actions** e **Secrets** em **Read and write**).
     Com ele o script também aciona o radar a cada 15 minutos, porque o agendador do GitHub não está
     disparando nesta conta.
4. Volte ao editor, escolha a função **instalar** na lista do topo e clique em **Executar**.
   O Google vai pedir permissão para ler o Gmail e acessar a internet: é o próprio script lendo os seus
   e-mails de alerta. Autorize.
5. Para testar o WhatsApp, escolha **testarWhatsApp** e clique em **Executar**.

Pronto. A partir daí, cada alerta que chegar vira mensagem no WhatsApp e card no site em até 5 minutos, e o radar do QuintoAndar e do Chaves na Mão roda a cada 15.

## Se algo não funcionar
- Em **Execuções** (menu da esquerda) aparece o que o script fez em cada rodada.
- Se um alerta chegar de um endereço diferente dos previstos, acrescente o domínio na linha `BUSCA`.
- O formato dos e-mails pode variar. Se um alerta vier sem preço, o aviso chega mesmo assim, marcado
  como "Atenção", com o link do anúncio. Mande um print do e-mail para ajustar a leitura.
