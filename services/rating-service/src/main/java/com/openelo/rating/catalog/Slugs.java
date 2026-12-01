package com.openelo.rating.catalog;

import java.text.Normalizer;
import java.util.OptionalLong;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Public ids are "<slug of the name>-<numeric id>" (bruno-fernandes-240306): readable, and stable
// because only the trailing number is used to look anything up.
public final class Slugs {

	private static final Pattern TRAILING_ID = Pattern.compile("(?:^|-)(\\d{1,18})$");

	private Slugs() {
	}

	public static String slug(String text) {
		if (text == null) {
			return "";
		}
		String ascii = Normalizer.normalize(text, Normalizer.Form.NFKD).replaceAll("\\p{M}", "");
		return ascii.toLowerCase().replaceAll("[^a-z0-9]+", "-").replaceAll("(^-+|-+$)", "");
	}

	public static String id(String name, long numericId) {
		String slug = slug(name);
		return slug.isEmpty() ? Long.toString(numericId) : slug + "-" + numericId;
	}

	public static OptionalLong numericId(String publicId) {
		if (publicId == null) {
			return OptionalLong.empty();
		}
		Matcher m = TRAILING_ID.matcher(publicId);
		return m.find() ? OptionalLong.of(Long.parseLong(m.group(1))) : OptionalLong.empty();
	}

	// "premier-league" -> "Premier League"; competition names in the research store are slugs.
	public static String title(String slug) {
		if (slug == null || slug.isBlank()) {
			return "";
		}
		StringBuilder out = new StringBuilder();
		for (String word : slug.split("[-_ ]+")) {
			if (word.isEmpty()) {
				continue;
			}
			if (!out.isEmpty()) {
				out.append(' ');
			}
			out.append(Character.toUpperCase(word.charAt(0))).append(word.substring(1));
		}
		return out.toString();
	}
}
