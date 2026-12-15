package com.openelo.market.mail;

import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

// Plain-text mail over SMTP (Gmail for the beta; any SMTP host later). Switched off unless OPENELO_SMTP_HOST is set:
// then every send is a no-op. Sends happen on a background thread and never throw, so an account or a waitlist
// entry is saved even when the mail can't go out. A daily cap keeps a burst of sign-ups under Gmail's limit.
@Service
public class Mailer {

	private static final Logger log = LoggerFactory.getLogger(Mailer.class);

	private final JavaMailSender sender;

	private final String from;

	private final int dailyCap;

	private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
		Thread t = new Thread(r, "mailer");
		t.setDaemon(true);
		return t;
	});

	private LocalDate day = LocalDate.now(ZoneOffset.UTC);

	private int sentToday;

	Mailer(ObjectProvider<JavaMailSender> sender, @Value("${openelo.mail.from:}") String from,
			@Value("${openelo.mail.daily-cap:300}") int dailyCap) {
		this.sender = sender.getIfAvailable();
		this.from = from;
		this.dailyCap = dailyCap;
	}

	public boolean enabled() {
		return sender != null && !from.isBlank();
	}

	public void send(String to, String subject, String text) {
		if (!enabled() || !allow()) {
			return;
		}
		worker.submit(() -> {
			try {
				var m = new SimpleMailMessage();
				m.setFrom(from);
				m.setTo(to);
				m.setSubject(subject);
				m.setText(text);
				sender.send(m);
			}
			catch (Exception e) {
				log.warn("Mail to a new sign-up failed: {}", e.getMessage());
			}
		});
	}

	private synchronized boolean allow() {
		LocalDate today = LocalDate.now(ZoneOffset.UTC);
		if (!today.equals(day)) {
			day = today;
			sentToday = 0;
		}
		return sentToday++ < dailyCap;
	}
}
