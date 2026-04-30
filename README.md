## Documentazione

### Lista dei cluster per clawler
Ho suddiviso le richieste in 5 classi differenti, ordinate per likelihood che siano Bot.
1. cloudflare inietta nella richiesta un tag (cfVerifiedBotCategory) indicando l'agente
2. è presente un header user-agent
3. sono presenti un po di espressioni generiche che possono indicare una richiesta atipica ().
4. mancano tag inseriti sempre dai browser
5. categoria di default, se la richiesta ricade in questa categoria viene classificata come umana

#### Richieste usate per testare il comportamento del worker:
 * bot 1) curl -s -A "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; GPTBot/1.2; +https://openai.com/gptbot" https://www.tuurbo-ecommerce.com/ | head -20
 * bot 2) curl -s -A "Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)" https://www.tuurbo-ecommerce.com/ | head -20
 * bot 3) curl -s https://www.tuurbo-ecommerce.com/ | head -20
 * bot 4) curl -s -A "python-requests/2.31.0" https://www.tuurbo-ecommerce.com/ | head -20
 * non bot 5) curl -s -A "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36" https://www.tuurbo-ecommerce.com/ | head -20
### 