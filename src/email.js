// Reminders that go out by themselves (1.0.59). The studio's own email account sends them (its SMTP server:
// Gmail, Outlook, the web host's mail); nothing passes through Poli International. Clients without an email,
// or who said no to emails, are on the "To send today" list instead: one tap opens WhatsApp or LINE with the
// text filled in, as before.
//
// What goes out, each with its own switch: a reminder some hours before the appointment, the aftercare sheet
// after a completed session, a healing check-in some days later. An appointment remembers what was sent for
// it (a.sent[kind] = when), so nothing goes twice; a message is only sent inside its window (a studio that
// switches reminders on does not email last month's clients).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { aftercareText, UNCHECKED } from './aftercare-texts.js';
import { isConsultation } from './bookings.js';

export const KINDS = ['reminder', 'aftercare', 'checkin', 'deposit', 'downsize', 'balance'];
export const LANGS = ['en', 'fr', 'it', 'de', 'es', 'nl', 'pt', 'th'];
export const DEFAULTS = { host: '', port: 587, secure: false, user: '', from_name: '', from_email: '', lang: 'en',
  reminder: { on: false, hours: 24 }, aftercare: { on: false, hours: 2 }, checkin: { on: false, days: 7 },
  deposit: { on: false, link: '' }, downsize: { on: false, days: 2 }, balance: { on: false, days: 7 } };

// ---------------------------------------------------------------------------------------------
// The texts, in the 8 languages. {client} {studio} {date} {time} {artist} {service} {phone} {days} {sheet} {link} {downsize}
// ---------------------------------------------------------------------------------------------
export const TEXTS = {
  en: {
    reminder: ['Your appointment at {studio}: {date}, {time}', 'Hello {client},\n\nThis is a reminder of your appointment at {studio} on {date} at {time}{with}.\n\nIf you need to change it, reply to this email or call {phone}.\n\nSee you soon,\n{studio}'],
    aftercare: ['Looking after your {service}', 'Hello {client},\n\nThank you for coming to {studio}. Here is how to look after it:\n\n{sheet}\n\nIf anything worries you, reply to this email or call {phone}.\n\n{studio}'],
    checkin: ['How is it healing?', 'Hello {client},\n\nIt has been {days} days since your visit to {studio}. How is it healing? If you have a question or would like a check-up, reply to this email or call {phone}.\n\n{studio}'],
    deposit: ["Your deposit for {studio}", "Hello {client},\n\nTo confirm your appointment at {studio} on {date} at {time}{with}, please pay the deposit here:\n{link}\n\nIf you have a question, reply to this email or call {phone}.\n\n{studio}"],
    downsize: ["Time to change your jewellery", "Hello {client},\n\nYour piercing from {studio} is ready for shorter jewellery around {downsize}. A bar that is too long can snag and move the piercing, so please come in or reply to book the change. You can also call {phone}.\n\n{studio}"],
    balance: ["A reminder from {studio}", "Hello {client},\n\nThank you again for your visit to {studio} on {date}. {amount} is still to be paid.\n\nIf you have already paid, please ignore this message. If you have a question, reply to this email or call {phone}.\n\n{studio}"],
    with: ' with {artist}',
    e_enquiry: ["Your enquiry at {studio}", "Hello {client},\n\nThank you for your message to {studio} about {wants}. We would be glad to talk about it: when could you come in for a consultation?\n\nReply to this email or call {phone}.\n\n{studio}"],
    e_consultation: ["Your consultation at {studio}: {date}, {time}", "Hello {client},\n\nYour consultation at {studio} is on {date} at {time}. Bring any pictures or ideas you have.\n\nIf you need to change it, reply to this email or call {phone}.\n\n{studio}"],
    e_quote: ["Your quote from {studio}", "Hello {client},\n\nThank you for coming to talk with us. For {wants}, our price is {amount}.\n\nIf you would like to go ahead, reply to this email or call {phone}.\n\n{studio}"],
    e_deposit: ["Your deposit for {studio}", "Hello {client},\n\nTo book {wants}, please pay a deposit of {amount}.{linkline}\n\nOnce it is paid we will confirm your date. If you have a question, reply to this email or call {phone}.\n\n{studio}"],
    e_booked: ["Your appointment at {studio} is booked", "Hello {client},\n\nThank you: your appointment at {studio} is booked for {date} at {time}. We look forward to seeing you.\n\nIf you need to change it, reply to this email or call {phone}.\n\n{studio}"],
    e_your_project: "your project",
    r_receipt: "Receipt",
    r_total: "Total",
    r_paid_by: "Paid by",
    r_thanks: "Thank you.",
    r_lot: "lot",
    r_methods: {"Cash": "Cash", "Card": "Card", "Bank transfer": "Bank transfer", "Other": "Other"},
  },
  fr: {
    reminder: ['Votre rendez-vous chez {studio} : {date}, {time}', 'Bonjour {client},\n\nNous vous rappelons votre rendez-vous chez {studio} le {date} à {time}{with}.\n\nSi vous devez le changer, répondez à cet e-mail ou appelez le {phone}.\n\nÀ bientôt,\n{studio}'],
    aftercare: ['Prendre soin de votre {service}', 'Bonjour {client},\n\nMerci de votre visite chez {studio}. Voici comment en prendre soin :\n\n{sheet}\n\nSi quelque chose vous inquiète, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}'],
    checkin: ['Comment se passe la cicatrisation ?', 'Bonjour {client},\n\nVotre visite chez {studio} date de {days} jours. Comment se passe la cicatrisation ? Pour une question ou un contrôle, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}'],
    deposit: ["Votre acompte pour {studio}", "Bonjour {client},\n\nPour confirmer votre rendez-vous chez {studio} le {date} à {time}{with}, merci de régler l'acompte ici :\n{link}\n\nPour toute question, répondez à cet email ou appelez le {phone}.\n\n{studio}"],
    downsize: ["Le moment de changer votre bijou", "Bonjour {client},\n\nVotre piercing fait chez {studio} est prêt pour un bijou plus court vers le {downsize}. Une barre trop longue peut s'accrocher et faire bouger le piercing : passez nous voir ou répondez pour prendre rendez-vous. Vous pouvez aussi appeler le {phone}.\n\n{studio}"],
    balance: ["Un rappel de {studio}", "Bonjour {client},\n\nMerci encore pour votre visite chez {studio} le {date}. Il reste {amount} à régler.\n\nSi vous avez déjà payé, ne tenez pas compte de ce message. Pour toute question, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}"],
    with: ' avec {artist}',
    e_enquiry: ["Votre demande chez {studio}", "Bonjour {client},\n\nMerci pour votre message à {studio} au sujet de {wants}. Nous serons ravis d'en parler : quand pourriez-vous venir pour une consultation ?\n\nRépondez à cet e-mail ou appelez le {phone}.\n\n{studio}"],
    e_consultation: ["Votre consultation chez {studio} : {date}, {time}", "Bonjour {client},\n\nVotre consultation chez {studio} a lieu le {date} à {time}. Apportez vos images ou vos idées.\n\nSi vous devez la changer, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}"],
    e_quote: ["Votre devis de {studio}", "Bonjour {client},\n\nMerci d'avoir pris le temps d'en parler avec nous. Pour {wants}, notre prix est de {amount}.\n\nSi vous souhaitez continuer, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}"],
    e_deposit: ["Votre acompte pour {studio}", "Bonjour {client},\n\nPour réserver {wants}, merci de régler un acompte de {amount}.{linkline}\n\nDès qu'il est réglé, nous confirmons votre date. Pour toute question, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}"],
    e_booked: ["Votre rendez-vous chez {studio} est réservé", "Bonjour {client},\n\nMerci : votre rendez-vous chez {studio} est réservé le {date} à {time}. Au plaisir de vous voir.\n\nSi vous devez le changer, répondez à cet e-mail ou appelez le {phone}.\n\n{studio}"],
    e_your_project: "votre projet",
    r_receipt: "Reçu",
    r_total: "Total",
    r_paid_by: "Payé par",
    r_thanks: "Merci.",
    r_lot: "lot",
    r_methods: {"Cash": "Espèces", "Card": "Carte", "Bank transfer": "Virement", "Other": "Autre"},
  },
  it: {
    reminder: ['Il tuo appuntamento da {studio}: {date}, {time}', 'Ciao {client},\n\nti ricordiamo il tuo appuntamento da {studio} il {date} alle {time}{with}.\n\nSe devi spostarlo, rispondi a questa email o chiama il {phone}.\n\nA presto,\n{studio}'],
    aftercare: ['Come prenderti cura del tuo {service}', 'Ciao {client},\n\ngrazie per la tua visita da {studio}. Ecco come prendertene cura:\n\n{sheet}\n\nSe qualcosa ti preoccupa, rispondi a questa email o chiama il {phone}.\n\n{studio}'],
    checkin: ['Come sta guarendo?', 'Ciao {client},\n\nsono passati {days} giorni dalla tua visita da {studio}. Come sta guarendo? Per una domanda o un controllo, rispondi a questa email o chiama il {phone}.\n\n{studio}'],
    deposit: ["Il tuo acconto per {studio}", "Ciao {client},\n\nper confermare il tuo appuntamento da {studio} il {date} alle {time}{with}, paga l'acconto qui:\n{link}\n\nPer qualsiasi domanda, rispondi a questa email o chiama il {phone}.\n\n{studio}"],
    downsize: ["È ora di cambiare il gioiello", "Ciao {client},\n\nil tuo piercing fatto da {studio} è pronto per un gioiello più corto verso il {downsize}. Una barretta troppo lunga può impigliarsi e spostare il piercing: passa da noi o rispondi per prenotare il cambio. Puoi anche chiamare il {phone}.\n\n{studio}"],
    balance: ["Un promemoria da {studio}", "Ciao {client},\n\ngrazie ancora per la tua visita da {studio} il {date}. Restano da pagare {amount}.\n\nSe hai già pagato, ignora questo messaggio. Per qualsiasi domanda, rispondi a questa email o chiama il {phone}.\n\n{studio}"],
    with: ' con {artist}',
    e_enquiry: ["La tua richiesta a {studio}", "Ciao {client},\n\ngrazie per il tuo messaggio a {studio} su {wants}. Ne parliamo volentieri: quando potresti venire per una consulenza?\n\nRispondi a questa email o chiama il {phone}.\n\n{studio}"],
    e_consultation: ["La tua consulenza da {studio}: {date}, {time}", "Ciao {client},\n\nla tua consulenza da {studio} è il {date} alle {time}. Porta le immagini o le idee che hai.\n\nSe devi spostarla, rispondi a questa email o chiama il {phone}.\n\n{studio}"],
    e_quote: ["Il tuo preventivo da {studio}", "Ciao {client},\n\ngrazie per averne parlato con noi. Per {wants}, il nostro prezzo è {amount}.\n\nSe vuoi procedere, rispondi a questa email o chiama il {phone}.\n\n{studio}"],
    e_deposit: ["Il tuo acconto per {studio}", "Ciao {client},\n\nper prenotare {wants}, paga un acconto di {amount}.{linkline}\n\nAppena è pagato confermiamo la tua data. Per qualsiasi domanda, rispondi a questa email o chiama il {phone}.\n\n{studio}"],
    e_booked: ["Il tuo appuntamento da {studio} è prenotato", "Ciao {client},\n\ngrazie: il tuo appuntamento da {studio} è prenotato il {date} alle {time}. Ti aspettiamo.\n\nSe devi spostarlo, rispondi a questa email o chiama il {phone}.\n\n{studio}"],
    e_your_project: "il tuo progetto",
    r_receipt: "Ricevuta",
    r_total: "Totale",
    r_paid_by: "Pagato con",
    r_thanks: "Grazie.",
    r_lot: "lotto",
    r_methods: {"Cash": "Contanti", "Card": "Carta", "Bank transfer": "Bonifico", "Other": "Altro"},
  },
  de: {
    reminder: ['Ihr Termin bei {studio}: {date}, {time}', 'Hallo {client},\n\nwir erinnern Sie an Ihren Termin bei {studio} am {date} um {time}{with}.\n\nWenn Sie ihn ändern müssen, antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\nBis bald,\n{studio}'],
    aftercare: ['Pflege für Ihr {service}', 'Hallo {client},\n\ndanke für Ihren Besuch bei {studio}. So pflegen Sie es:\n\n{sheet}\n\nWenn Sie etwas beunruhigt, antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}'],
    checkin: ['Wie verläuft die Heilung?', 'Hallo {client},\n\nIhr Besuch bei {studio} ist {days} Tage her. Wie verläuft die Heilung? Bei Fragen oder für eine Kontrolle antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}'],
    deposit: ["Ihre Anzahlung für {studio}", "Hallo {client},\n\num Ihren Termin bei {studio} am {date} um {time}{with} zu bestätigen, zahlen Sie bitte die Anzahlung hier:\n{link}\n\nBei Fragen antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    downsize: ["Zeit für kürzeren Schmuck", "Hallo {client},\n\nIhr Piercing von {studio} ist um den {downsize} bereit für kürzeren Schmuck. Ein zu langer Stab kann hängen bleiben und das Piercing verschieben: Kommen Sie vorbei oder antworten Sie, um den Wechsel zu buchen. Sie können auch {phone} anrufen.\n\n{studio}"],
    balance: ["Eine Erinnerung von {studio}", "Hallo {client},\n\nnochmals danke für Ihren Besuch bei {studio} am {date}. Es sind noch {amount} offen.\n\nWenn Sie bereits bezahlt haben, ignorieren Sie diese Nachricht bitte. Bei Fragen antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    with: ' mit {artist}',
    e_enquiry: ["Ihre Anfrage bei {studio}", "Hallo {client},\n\ndanke für Ihre Nachricht an {studio} zu {wants}. Wir sprechen gern darüber: Wann könnten Sie zu einer Beratung kommen?\n\nAntworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    e_consultation: ["Ihre Beratung bei {studio}: {date}, {time}", "Hallo {client},\n\nIhre Beratung bei {studio} ist am {date} um {time}. Bringen Sie Bilder oder Ideen mit.\n\nWenn Sie sie ändern müssen, antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    e_quote: ["Ihr Angebot von {studio}", "Hallo {client},\n\ndanke, dass Sie zum Gespräch gekommen sind. Für {wants} beträgt unser Preis {amount}.\n\nWenn Sie fortfahren möchten, antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    e_deposit: ["Ihre Anzahlung für {studio}", "Hallo {client},\n\num {wants} zu buchen, zahlen Sie bitte eine Anzahlung von {amount}.{linkline}\n\nSobald sie bezahlt ist, bestätigen wir Ihren Termin. Bei Fragen antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    e_booked: ["Ihr Termin bei {studio} ist gebucht", "Hallo {client},\n\ndanke: Ihr Termin bei {studio} ist am {date} um {time} gebucht. Wir freuen uns auf Sie.\n\nWenn Sie ihn ändern müssen, antworten Sie auf diese E-Mail oder rufen Sie {phone} an.\n\n{studio}"],
    e_your_project: "Ihr Vorhaben",
    r_receipt: "Beleg",
    r_total: "Summe",
    r_paid_by: "Bezahlt mit",
    r_thanks: "Vielen Dank.",
    r_lot: "Charge",
    r_methods: {"Cash": "Bar", "Card": "Karte", "Bank transfer": "Überweisung", "Other": "Sonstiges"},
  },
  es: {
    reminder: ['Su cita en {studio}: {date}, {time}', 'Hola {client}:\n\nLe recordamos su cita en {studio} el {date} a las {time}{with}.\n\nSi necesita cambiarla, responda a este correo o llame al {phone}.\n\nHasta pronto,\n{studio}'],
    aftercare: ['Cómo cuidar su {service}', 'Hola {client}:\n\nGracias por venir a {studio}. Así debe cuidarlo:\n\n{sheet}\n\nSi algo le preocupa, responda a este correo o llame al {phone}.\n\n{studio}'],
    checkin: ['¿Cómo va la cicatrización?', 'Hola {client}:\n\nHan pasado {days} días desde su visita a {studio}. ¿Cómo va la cicatrización? Si tiene alguna pregunta o quiere una revisión, responda a este correo o llame al {phone}.\n\n{studio}'],
    deposit: ["Su depósito para {studio}", "Hola {client}:\n\nPara confirmar su cita en {studio} el {date} a las {time}{with}, pague el depósito aquí:\n{link}\n\nSi tiene alguna pregunta, responda a este correo o llame al {phone}.\n\n{studio}"],
    downsize: ["Es hora de cambiar la joya", "Hola {client}:\n\nSu piercing de {studio} está listo para una joya más corta hacia el {downsize}. Una barra demasiado larga puede engancharse y mover el piercing: venga o responda para reservar el cambio. También puede llamar al {phone}.\n\n{studio}"],
    balance: ["Un recordatorio de {studio}", "Hola {client}:\n\nGracias de nuevo por su visita a {studio} el {date}. Quedan {amount} por pagar.\n\nSi ya ha pagado, ignore este mensaje. Si tiene alguna pregunta, responda a este correo o llame al {phone}.\n\n{studio}"],
    with: ' con {artist}',
    e_enquiry: ["Su solicitud a {studio}", "Hola {client}:\n\nGracias por su mensaje a {studio} sobre {wants}. Nos encantará hablarlo: ¿cuándo podría venir a una consulta?\n\nResponda a este correo o llame al {phone}.\n\n{studio}"],
    e_consultation: ["Su consulta en {studio}: {date}, {time}", "Hola {client}:\n\nSu consulta en {studio} es el {date} a las {time}. Traiga las imágenes o ideas que tenga.\n\nSi necesita cambiarla, responda a este correo o llame al {phone}.\n\n{studio}"],
    e_quote: ["Su presupuesto de {studio}", "Hola {client}:\n\nGracias por venir a hablar con nosotros. Para {wants}, nuestro precio es {amount}.\n\nSi quiere seguir adelante, responda a este correo o llame al {phone}.\n\n{studio}"],
    e_deposit: ["Su depósito para {studio}", "Hola {client}:\n\nPara reservar {wants}, pague un depósito de {amount}.{linkline}\n\nEn cuanto esté pagado, confirmaremos su fecha. Si tiene alguna pregunta, responda a este correo o llame al {phone}.\n\n{studio}"],
    e_booked: ["Su cita en {studio} está reservada", "Hola {client}:\n\nGracias: su cita en {studio} está reservada para el {date} a las {time}. Le esperamos.\n\nSi necesita cambiarla, responda a este correo o llame al {phone}.\n\n{studio}"],
    e_your_project: "su proyecto",
    r_receipt: "Recibo",
    r_total: "Total",
    r_paid_by: "Pagado con",
    r_thanks: "Gracias.",
    r_lot: "lote",
    r_methods: {"Cash": "Efectivo", "Card": "Tarjeta", "Bank transfer": "Transferencia", "Other": "Otro"},
  },
  nl: {
    reminder: ['Uw afspraak bij {studio}: {date}, {time}', 'Hallo {client},\n\nWe herinneren u aan uw afspraak bij {studio} op {date} om {time}{with}.\n\nMoet u hem verzetten? Beantwoord deze e-mail of bel {phone}.\n\nTot snel,\n{studio}'],
    aftercare: ['Zo verzorgt u uw {service}', 'Hallo {client},\n\nBedankt voor uw bezoek aan {studio}. Zo verzorgt u het:\n\n{sheet}\n\nMaakt u zich ergens zorgen over? Beantwoord deze e-mail of bel {phone}.\n\n{studio}'],
    checkin: ['Hoe geneest het?', 'Hallo {client},\n\nUw bezoek aan {studio} is {days} dagen geleden. Hoe geneest het? Heeft u een vraag of wilt u een controle? Beantwoord deze e-mail of bel {phone}.\n\n{studio}'],
    deposit: ["Uw aanbetaling voor {studio}", "Hallo {client},\n\nOm uw afspraak bij {studio} op {date} om {time}{with} te bevestigen, betaalt u de aanbetaling hier:\n{link}\n\nHeeft u een vraag? Beantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    downsize: ["Tijd voor een korter sieraad", "Hallo {client},\n\nUw piercing van {studio} is rond {downsize} klaar voor een korter sieraad. Een te lange staaf kan blijven haken en de piercing verplaatsen: kom langs of beantwoord deze e-mail om de wissel te boeken. U kunt ook {phone} bellen.\n\n{studio}"],
    balance: ["Een herinnering van {studio}", "Hallo {client},\n\nNogmaals bedankt voor uw bezoek aan {studio} op {date}. Er staat nog {amount} open.\n\nHeeft u al betaald? Dan kunt u dit bericht negeren. Heeft u een vraag? Beantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    with: ' met {artist}',
    e_enquiry: ["Uw aanvraag bij {studio}", "Hallo {client},\n\nBedankt voor uw bericht aan {studio} over {wants}. We praten er graag over: wanneer kunt u langskomen voor een consult?\n\nBeantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    e_consultation: ["Uw consult bij {studio}: {date}, {time}", "Hallo {client},\n\nUw consult bij {studio} is op {date} om {time}. Neem afbeeldingen of ideeën mee.\n\nMoet u het verzetten? Beantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    e_quote: ["Uw offerte van {studio}", "Hallo {client},\n\nBedankt dat u langskwam voor een gesprek. Voor {wants} is onze prijs {amount}.\n\nWilt u verder? Beantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    e_deposit: ["Uw aanbetaling voor {studio}", "Hallo {client},\n\nOm {wants} te boeken, betaalt u een aanbetaling van {amount}.{linkline}\n\nZodra die betaald is, bevestigen we uw datum. Heeft u een vraag? Beantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    e_booked: ["Uw afspraak bij {studio} is geboekt", "Hallo {client},\n\nBedankt: uw afspraak bij {studio} is geboekt op {date} om {time}. We zien u graag.\n\nMoet u hem verzetten? Beantwoord deze e-mail of bel {phone}.\n\n{studio}"],
    e_your_project: "uw ontwerp",
    r_receipt: "Bon",
    r_total: "Totaal",
    r_paid_by: "Betaald met",
    r_thanks: "Bedankt.",
    r_lot: "partij",
    r_methods: {"Cash": "Contant", "Card": "Kaart", "Bank transfer": "Overschrijving", "Other": "Anders"},
  },
  pt: {
    reminder: ['O seu agendamento em {studio}: {date}, {time}', 'Olá {client},\n\nLembramos o seu agendamento em {studio} no dia {date} às {time}{with}.\n\nSe precisar mudar, responda a este e-mail ou ligue para {phone}.\n\nAté breve,\n{studio}'],
    aftercare: ['Como cuidar do seu {service}', 'Olá {client},\n\nObrigado pela sua visita a {studio}. Veja como cuidar:\n\n{sheet}\n\nSe tiver alguma preocupação, responda a este e-mail ou ligue para {phone}.\n\n{studio}'],
    checkin: ['Como está a cicatrização?', 'Olá {client},\n\nJá se passaram {days} dias desde a sua visita a {studio}. Como está a cicatrização? Se tiver alguma dúvida ou quiser uma revisão, responda a este e-mail ou ligue para {phone}.\n\n{studio}'],
    deposit: ["O seu sinal para {studio}", "Olá {client},\n\nPara confirmar o seu agendamento em {studio} no dia {date} às {time}{with}, pague o sinal aqui:\n{link}\n\nSe tiver alguma dúvida, responda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    downsize: ["Hora de trocar a joia", "Olá {client},\n\nO seu piercing feito em {studio} está pronto para uma joia mais curta por volta de {downsize}. Uma haste comprida demais pode prender e deslocar o piercing: passe aqui ou responda para agendar a troca. Também pode ligar para {phone}.\n\n{studio}"],
    balance: ["Um lembrete de {studio}", "Olá {client},\n\nObrigado mais uma vez pela sua visita a {studio} em {date}. Ainda falta pagar {amount}.\n\nSe já pagou, ignore esta mensagem. Se tiver alguma pergunta, responda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    with: ' com {artist}',
    e_enquiry: ["O seu pedido a {studio}", "Olá {client},\n\nObrigado pela sua mensagem a {studio} sobre {wants}. Vamos adorar conversar: quando você pode vir para uma consulta?\n\nResponda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    e_consultation: ["A sua consulta em {studio}: {date}, {time}", "Olá {client},\n\nA sua consulta em {studio} é no dia {date} às {time}. Traga as imagens ou ideias que tiver.\n\nSe precisar mudar, responda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    e_quote: ["O seu orçamento de {studio}", "Olá {client},\n\nObrigado por ter vindo falar com a gente. Para {wants}, o nosso preço é {amount}.\n\nSe quiser seguir em frente, responda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    e_deposit: ["O seu sinal para {studio}", "Olá {client},\n\nPara agendar {wants}, pague um sinal de {amount}.{linkline}\n\nAssim que estiver pago, confirmamos a sua data. Se tiver alguma dúvida, responda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    e_booked: ["O seu agendamento em {studio} está confirmado", "Olá {client},\n\nObrigado: o seu agendamento em {studio} está confirmado para o dia {date} às {time}. Até breve.\n\nSe precisar mudar, responda a este e-mail ou ligue para {phone}.\n\n{studio}"],
    e_your_project: "o seu projeto",
    r_receipt: "Recibo",
    r_total: "Total",
    r_paid_by: "Pago com",
    r_thanks: "Obrigado.",
    r_lot: "lote",
    r_methods: {"Cash": "Dinheiro", "Card": "Cartão", "Bank transfer": "Transferência", "Other": "Outro"},
  },
  th: {
    reminder: ['นัดหมายของคุณที่ {studio}: {date} {time}', 'สวัสดีคุณ {client}\n\nขอแจ้งเตือนนัดหมายของคุณที่ {studio} วันที่ {date} เวลา {time}{with}\n\nหากต้องการเปลี่ยนนัด โปรดตอบกลับอีเมลนี้หรือโทร {phone}\n\nแล้วพบกัน\n{studio}'],
    aftercare: ['วิธีดูแล {service} ของคุณ', 'สวัสดีคุณ {client}\n\nขอบคุณที่มาใช้บริการที่ {studio} วิธีดูแลมีดังนี้\n\n{sheet}\n\nหากมีสิ่งใดที่กังวล โปรดตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}'],
    checkin: ['แผลหายเป็นอย่างไรบ้าง', 'สวัสดีคุณ {client}\n\nผ่านมา {days} วันแล้วตั้งแต่คุณมาที่ {studio} แผลหายเป็นอย่างไรบ้าง หากมีคำถามหรือต้องการให้ตรวจดู โปรดตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}'],
    deposit: ["มัดจำสำหรับ {studio}", "สวัสดีคุณ {client}\n\nเพื่อยืนยันนัดหมายที่ {studio} วันที่ {date} เวลา {time}{with} กรุณาชำระมัดจำที่นี่:\n{link}\n\nหากมีคำถาม ตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    downsize: ["ถึงเวลาเปลี่ยนจิวเวลรี่", "สวัสดีคุณ {client}\n\nรูเจาะของคุณจาก {studio} พร้อมเปลี่ยนเป็นจิวที่สั้นลงประมาณวันที่ {downsize} ก้านที่ยาวเกินไปอาจเกี่ยวและทำให้รูเจาะเคลื่อน แวะมาที่ร้านหรือตอบกลับเพื่อนัดเปลี่ยน หรือโทร {phone}\n\n{studio}"],
    balance: ["การแจ้งเตือนจาก {studio}", "สวัสดีคุณ{client}\n\nขอบคุณอีกครั้งที่มาใช้บริการที่ {studio} เมื่อ{date} ยังมียอดค้างชำระ {amount}\n\nหากคุณชำระแล้ว โปรดข้ามข้อความนี้ หากมีคำถาม ตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    with: ' กับ {artist}',
    e_enquiry: ["คำถามของคุณถึง {studio}", "สวัสดีคุณ{client}\n\nขอบคุณสำหรับข้อความถึง {studio} เรื่อง {wants} เรายินดีพูดคุยรายละเอียด คุณสะดวกเข้ามาปรึกษาเมื่อไร\n\nตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    e_consultation: ["นัดปรึกษาของคุณที่ {studio}: {date} {time}", "สวัสดีคุณ{client}\n\nนัดปรึกษาของคุณที่ {studio} คือวัน{date} เวลา {time} นำรูปหรือไอเดียที่มีมาด้วยได้เลย\n\nหากต้องการเปลี่ยน ตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    e_quote: ["ใบเสนอราคาจาก {studio}", "สวัสดีคุณ{client}\n\nขอบคุณที่มาพูดคุยกับเรา สำหรับ {wants} ราคาของเราคือ {amount}\n\nหากต้องการดำเนินการต่อ ตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    e_deposit: ["มัดจำของคุณสำหรับ {studio}", "สวัสดีคุณ{client}\n\nหากต้องการจอง {wants} กรุณาชำระมัดจำ {amount}{linkline}\n\nเมื่อชำระแล้ว เราจะยืนยันวันของคุณ หากมีคำถาม ตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    e_booked: ["นัดของคุณที่ {studio} จองแล้ว", "สวัสดีคุณ{client}\n\nขอบคุณ นัดของคุณที่ {studio} จองแล้วสำหรับวัน{date} เวลา {time} แล้วพบกัน\n\nหากต้องการเปลี่ยน ตอบกลับอีเมลนี้หรือโทร {phone}\n\n{studio}"],
    e_your_project: "งานของคุณ",
    r_receipt: "ใบเสร็จ",
    r_total: "รวม",
    r_paid_by: "ชำระด้วย",
    r_thanks: "ขอบคุณ",
    r_lot: "ล็อต",
    r_methods: {"Cash": "เงินสด", "Card": "บัตร", "Bank transfer": "โอนเงิน", "Other": "อื่น ๆ"},
  },
};

// ---------------------------------------------------------------------------------------------
// The account password: kept encrypted in the database, with a key in a file beside it (mail.key), so a copy
// of the database alone does not give it away. It is never sent back to a browser.
// ---------------------------------------------------------------------------------------------
function keyOf(dataDir) {
  const file = path.join(dataDir, 'mail.key');
  try { const k = fs.readFileSync(file); if (k.length === 32) return k; } catch (e) { /* first time */ }
  const k = crypto.randomBytes(32);
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, k, { mode: 0o600 });
  return k;
}
export function seal(dataDir, text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', keyOf(dataDir), iv);
  const out = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), out].map((b) => b.toString('base64')).join('.');
}
export function unseal(dataDir, sealed) {
  try {
    const [iv, tag, data] = String(sealed || '').split('.').map((s) => Buffer.from(s, 'base64'));
    const d = crypto.createDecipheriv('aes-256-gcm', keyOf(dataDir), iv);
    d.setAuthTag(tag);
    return Buffer.concat([d.update(data), d.final()]).toString('utf8');
  } catch (e) { return ''; }
}

// What a browser may see of the settings: everything but the password.
export const publicSettings = (s) => {
  const { pass_sealed, ...rest } = { ...DEFAULTS, ...s };
  return { ...rest, password_set: !!pass_sealed };
};

// The settings sent by Settings, Email: checked, then merged (an empty password keeps the saved one).
export function nextSettings(old, b, dataDir) {
  const n = { ...DEFAULTS, ...old };
  const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
  if (b.host !== undefined) n.host = str(b.host, 200);
  if (b.port !== undefined) n.port = Math.min(65535, Math.max(1, parseInt(b.port, 10) || 587));
  if (b.secure !== undefined) n.secure = !!b.secure;
  if (b.user !== undefined) n.user = str(b.user, 200);
  if (b.from_name !== undefined) n.from_name = str(b.from_name, 100);
  if (b.from_email !== undefined) n.from_email = str(b.from_email, 200);
  if (b.lang !== undefined && LANGS.includes(b.lang)) n.lang = b.lang;
  // another server or account: the saved password does not follow it, it is typed again (lifecycle pass 2026-12-21: a
  // new server address received the studio's mailbox password)
  if (!b.password && n.pass_sealed && (n.host !== (old || {}).host || Number(n.port) !== Number((old || {}).port) || n.user !== (old || {}).user)) delete n.pass_sealed;
  if (b.password) n.pass_sealed = seal(dataDir, String(b.password).slice(0, 500));
  if (b.forget_password) delete n.pass_sealed;
  // the deposit request carries the studio's own payment link (Stripe, Square, PayPal, a bank QR page): no link, no request
  if (b.deposit && typeof b.deposit === 'object') n.deposit = { on: !!b.deposit.on, link: str(b.deposit.link, 500) };
  if (b.downsize && typeof b.downsize === 'object') {
    const v = parseInt(b.downsize.days, 10);
    n.downsize = { on: !!b.downsize.on, days: Number.isFinite(v) ? Math.min(30, Math.max(0, v)) : DEFAULTS.downsize.days };
  }
  if (b.balance && typeof b.balance === 'object') {
    const v = parseInt(b.balance.days, 10);
    n.balance = { on: !!b.balance.on, days: Number.isFinite(v) ? Math.min(60, Math.max(1, v)) : DEFAULTS.balance.days };
  }
  for (const k of ['reminder', 'aftercare', 'checkin']) if (b[k] && typeof b[k] === 'object') {
    const unit = k === 'checkin' ? 'days' : 'hours';
    const v = parseInt(b[k][unit], 10);
    n[k] = { on: !!b[k].on, [unit]: Number.isFinite(v) ? Math.min(k === 'checkin' ? 365 : 168, Math.max(k === 'aftercare' ? 0 : 1, v)) : DEFAULTS[k][unit] };
  }
  const bad = [];
  if (n.from_email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(n.from_email)) bad.push('The sender address is not an email address.');
  if (n.host && !/^[A-Za-z0-9.-]+$/.test(n.host)) bad.push('The server name has characters a server name cannot have.');
  if (n.deposit.link && !/^https?:\/\/\S+$/i.test(n.deposit.link)) bad.push('The payment link must be a web address starting with https://');
  return { settings: n, error: bad[0] || null };
}

// set up enough to send: a server, a sender, and the password if the server wants a user name
export const ready = (s) => !!(s && s.host && s.from_email && (!s.user || s.pass_sealed));

export function transportFor(s, dataDir) {
  // requireTLS: the password never goes over a connection that was not encrypted first (lifecycle pass 2026-12-21)
  return nodemailer.createTransport({ host: s.host, port: s.port, secure: !!s.secure, requireTLS: !s.secure && !/^(localhost|127\.\d+\.\d+\.\d+|::1)$/i.test(String(s.host || '')),   // a relay on this computer: no network to listen on auth: s.user ? { user: s.user, pass: unseal(dataDir, s.pass_sealed) } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 30000 });
}

// ---------------------------------------------------------------------------------------------
// What is due
// ---------------------------------------------------------------------------------------------
const H = 3600 * 1000, D = 24 * H;
const startOf = (a) => Date.parse(a.datetime || a.date || '');
const UPCOMING = ['scheduled', 'confirmed', 'booked', 'pending'];

// The window in which a message of this kind may go for this appointment, or null.
export function windowOf(kind, a, s, owed = 0) {
  if (kind === 'balance') return balanceWindow(a, s, owed);
  const start = startOf(a);
  if (!Number.isFinite(start)) return null;
  const status = String(a.status || 'scheduled').toLowerCase();
  if (kind === 'reminder') return UPCOMING.includes(status) ? [start - s.reminder.hours * H, start] : null;
  // 1.0.64: a booking with a price and no deposit yet, from 30 days before until 2 hours before; entering the deposit stops it
  if (kind === 'deposit') return UPCOMING.includes(status) && s.deposit.link && Number(a.estimated_price) > 0 && !(Number(a.deposit_paid) > 0)
    ? [start - 30 * D, start - 2 * H] : null;
  // 1.0.64: the first downsize date of the piercings done at this visit, some days before it until 3 days after
  if (kind === 'downsize') {
    const d = downsizeOf(a);
    return d ? [d - s.downsize.days * D, d + 3 * D] : null;
  }
  if (status !== 'completed' || isConsultation(a)) return null;   // nothing to heal after a consultation (1.0.98)
  const end = start + (Number(a.duration_minutes) || 60) * 60 * 1000;
  if (kind === 'aftercare') return [end + s.aftercare.hours * H, end + s.aftercare.hours * H + 3 * D];
  if (kind === 'checkin') return [start + s.checkin.days * D, start + (s.checkin.days + 3) * D];
  return null;
}

// 1.0.87 (Henry): what is still owed after the visit, from the day the rest is due, every some days, 3 times at
// most; paid or cancelled stops it. Each one remembers itself: a.sent.balance, a.sent.balance2, a.sent.balance3.
export const BALANCE_TIMES = 3;
const balanceSent = (a) => Object.keys(a.sent || {}).filter((k) => /^balance\d*$/.test(k)).length;
export const sentKey = (kind, a) => (kind !== 'balance' ? kind : balanceSent(a) ? 'balance' + (balanceSent(a) + 1) : 'balance');
function balanceWindow(a, s, owed) {
  const n = balanceSent(a), from = Date.parse(String(a.balance_due || '') + 'T09:00:00');
  if (!(owed > 0) || a.balance_cleared || !Number.isFinite(from) || n >= BALANCE_TIMES) return null;
  const every = s.balance.days * D, start = from + n * every;
  return [start, start + every];
}
const downsizeOf = (a) => (a.piercings || []).map((p) => Date.parse(p.downsize_date + 'T09:00:00')).filter(Number.isFinite).sort((x, y) => x - y)[0] || null;

// Every message due now: [{ kind, appointment, client, by: 'email' | 'hand', owed }]. owedOf(a): what is still owed.
export function due(s, appointments, clientOf, now = Date.now(), owedOf = () => 0) {
  const out = [];
  for (const a of appointments) {
    if (a.archived || a.erased) continue;
    const c = clientOf(a);
    if (!c || c.archived) continue;
    for (const kind of KINDS) {
      if (!s[kind] || !s[kind].on || (a.sent && a.sent[sentKey(kind, a)])) continue;
      const owed = kind === 'balance' ? owedOf(a) : 0;
      const w = windowOf(kind, a, s, owed);
      if (!w || now < w[0] || now >= w[1]) continue;
      const failed = a.sent_error && a.sent_error[kind];
      const by = c.email && c.email_ok !== false && ready(s) && !failed ? 'email' : 'hand';
      if (by === 'hand' && !c.phone && !c.email) continue;
      out.push({ kind, appointment: a, client: c, by, error: failed || null, owed });
    }
  }
  return out;
}

// no phone in Settings: the sentence goes without it, not "or call ." (1.0.98)
const CALL = / (?:You can also call|Vous pouvez aussi appeler le|Sie können auch|También puede llamar al|Puoi anche chiamare il|U kunt ook|Também pode ligar para) \{phone\}[^.]*\.| ?(?:or call|ou appelez le|oder rufen Sie|o llame al|o chiama il|of bel|ou ligue para|หรือโทร) \{phone\}(?: an(?=\.))?/g;
export const fill = (t, v) => (v.phone ? t : t.replace(CALL, '')).replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? m : v[k]));

// The message for one due item, in the client's language (or the studio's).
export function messageFor({ kind, appointment: a, client: c, owed }, ctx) {
  const lang = LANGS.includes(c.language) ? c.language : ctx.lang;
  const T = TEXTS[lang] || TEXTS.en;
  const start = new Date(startOf(a));
  const sheet = kind === 'aftercare' ? ctx.sheetFor(a, lang) : null;
  const v = {
    client: String(c.name || '').split(/\s+/)[0] || c.name || '',
    studio: ctx.studio || 'the studio', phone: ctx.phone || '',
    date: start.toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'long', day: 'numeric', month: 'long' }),
    time: start.toLocaleTimeString(lang === 'en' ? 'en-GB' : lang, { hour: '2-digit', minute: '2-digit' }),
    artist: a.staff_name || a.artist_name || '', service: (sheet && sheet.title) || a.service_type || a.service || '',
    days: String(ctx.days || 7), link: ctx.link || '', amount: ctx.money ? ctx.money(owed || 0) : String(owed || 0),
    downsize: downsizeOf(a) ? new Date(downsizeOf(a)).toLocaleDateString(lang === 'en' ? 'en-GB' : lang, { weekday: 'long', day: 'numeric', month: 'long' }) : '',
    sheet: sheet ? [sheet.description, ...sheet.steps.map((x, i) => `${i + 1}. ${x}`), sheet.unchecked && `(${UNCHECKED[lang] || UNCHECKED.en})`].filter(Boolean).join('\n') : '',
  };
  v.with = v.artist ? fill(T.with, v) : '';
  const [subject, body] = T[kind];
  return { subject: fill(subject, v), body: fill(body, v), lang };
}

// The aftercare sheet for an appointment: piercing, PMU or tattoo by the service's name, then the first sheet.
export function sheetFinder(templates) {
  return (a, lang) => {
    const service = String(a.service_type || a.service || '').toLowerCase();
    const want = /pierc/.test(service) ? 'piercing' : /pmu|micro|brow|lip|permanent/.test(service) ? 'pmu' : 'tattoo';
    const t = templates.find((x) => String(x.id).toLowerCase() === want) || templates.find((x) => String(x.category || '').toLowerCase().includes(want)) || templates[0];
    return t ? aftercareText(t, lang) : null;
  };
}

// ---------------------------------------------------------------------------------------------
// The routes and the job. deps: { getSettings, setSettings, dataDir, appointments, clientOf, studio (() => {name,
// phone}), templates, log, quiet (() => true when nothing may be sent: an update's trial start, the demo) }
// ---------------------------------------------------------------------------------------------
export function installEmail(app, deps) {
  const { getSettings, setSettings, dataDir, appointments, clientOf, studio, templates, log, quiet, owed = () => new Map(), money } = deps;
  const ctx = (s) => ({ lang: s.lang, studio: studio().name, phone: studio().phone, days: s.checkin.days, link: s.deposit.link, sheetFor: sheetFinder(templates()), money });
  const dueNow = (s) => { const o = owed(); return due(s, appointments(), clientOf, Date.now(), (a) => o.get(a.id) || 0); };
  const settings = () => ({ ...DEFAULTS, ...getSettings() });
  const sendOne = (s, to, m) => transportFor(s, dataDir).sendMail({
    from: s.from_name ? { name: s.from_name, address: s.from_email } : s.from_email, to, subject: m.subject, text: m.body });

  app.get('/api/email/settings', (req, res) => res.json(publicSettings(settings())));
  app.put('/api/email/settings', (req, res) => {
    const { settings: n, error } = nextSettings(getSettings(), req.body || {}, dataDir);
    if (error) return res.status(400).json({ error });
    setSettings(n);
    res.json(publicSettings(n));
  });
  // a test message to the studio's own address: the plain reason when it fails (wrong password, server...)
  app.post('/api/email/test', async (req, res) => {
    const s = settings();
    if (!ready(s)) return res.status(400).json({ error: 'Fill in the server, the sender address and the password first.' });
    try {
      await sendOne(s, s.from_email, { subject: 'Studio CRM: test message', body: 'This test message from Studio CRM arrived: reminders can go out from this account.' });
      res.json({ ok: true, to: s.from_email });
    } catch (e) {
      res.status(502).json({ error: plainError(e) });
    }
  });

  // what a person sends by hand today: clients with no email (or who said no to emails), and emails that failed
  const handItems = () => {
    const s = settings();
    return dueNow(s).filter((d) => d.by === 'hand').map((d) => {
      const m = messageFor(d, ctx(s));
      return { appointment_id: d.appointment.id, kind: d.kind, client_id: d.client.id, client_name: d.client.name, phone: d.client.phone || '',
        email: d.client.email || '', subject: m.subject, body: m.body, error: d.error };
    });
  };
  app.get('/api/client-messages/today', (req, res) => res.json(handItems()));
  app.post('/api/client-messages/done', (req, res) => {
    const b = req.body || {};
    const a = appointments().find((x) => String(x.id) === String(b.appointment_id));
    if (!a || !KINDS.includes(b.kind)) return res.status(404).json({ error: 'That message is not on the list any more.' });
    a.sent = { ...(a.sent || {}), [sentKey(b.kind, a)]: 'by hand ' + new Date().toISOString() };
    res.json({ ok: true });
  });

  let running = false;
  async function pass() {
    if (running || quiet()) return 0;
    running = true;
    let sent = 0;
    try {
      const s = settings();
      if (!ready(s)) return 0;
      for (const d of dueNow(s).filter((x) => x.by === 'email')) {
        const m = messageFor(d, ctx(s));
        const a = d.appointment;
        try {
          await sendOne(s, d.client.email, m);
          a.sent = { ...(a.sent || {}), [sentKey(d.kind, a)]: new Date().toISOString() };
          sent++;
          log({ category: 'client', action: 'EMAIL_SENT', title: `${LABEL[d.kind]} emailed: ${d.client.name}`, details: m.subject, badgeColor: 'emerald' });
        } catch (e) {
          a.sent_error = { ...(a.sent_error || {}), [d.kind]: plainError(e) };
          log({ category: 'client', action: 'EMAIL_FAILED', title: `${LABEL[d.kind]} not sent: ${d.client.name}`, details: plainError(e), badgeColor: 'rose' });
        }
      }
    } finally { running = false; }
    return sent;
  }
  return { pass, handItems };
}

const LABEL = { reminder: 'Reminder', aftercare: 'Aftercare', checkin: 'Healing check-in', deposit: 'Deposit request', downsize: 'Downsize reminder', balance: 'Balance reminder' };

// what went wrong, in words a studio can act on
export function plainError(e) {
  const code = (e && (e.code || e.responseCode)) || '';
  if (code === 'EAUTH' || code === 535 || code === 534) return 'The email server refused the user name or password. For Gmail and Outlook, use an app password.';
  if (code === 'ECONNECTION' || code === 'ECONNREFUSED' || code === 'ENOTFOUND' || code === 'EDNS') return 'The email server could not be reached: check its name and port.';
  if (code === 'ETIMEDOUT' || code === 'ESOCKET') return 'The email server did not answer in time: check the port and the secure connection setting.';
  if (code === 'EENVELOPE' || code === 550 || code === 553) return 'The email server refused the address.';
  return 'The email was not sent: ' + String((e && e.message) || e).slice(0, 200);
}
