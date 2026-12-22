const std = @import("std");
const Ed25519 = std.crypto.sign.Ed25519;
const decoder = std.base64.url_safe_no_pad.Decoder;

// Adobe ExtendScript ExternalObject TaggedData layout on Windows.
const TaggedData = extern struct {
    data: extern union {
        integer: c_long,
        number: f64,
        string: ?[*:0]const u8,
    },
    tag: c_long,
    padding: c_long,
};

const bool_tag = 2;
const string_tag = 4;

export fn ESInitialize(_: ?[*]const TaggedData, _: c_long) [*:0]const u8 {
    return "authorize_ssss";
}

export fn ESGetVersion() c_long {
    return 1;
}

export fn ESTerminate() void {}
export fn ESFreeMem(_: ?*anyopaque) void {}

export fn authorize(args: [*]const TaggedData, count: c_long, result: *TaggedData) c_long {
    result.* = .{ .data = .{ .integer = 0 }, .tag = bool_tag, .padding = 0 };
    if (count != 4) return 0;
    for (args[0..4]) |arg| {
        if (arg.tag != string_tag or arg.data.string == null) return 0;
    }
    const authorized = validToken(
        std.mem.span(args[0].data.string.?),
        std.mem.span(args[1].data.string.?),
        std.mem.span(args[2].data.string.?),
        std.mem.span(args[3].data.string.?),
        std.time.timestamp(),
    );
    result.data.integer = @intFromBool(authorized);
    return 0;
}

fn validToken(token: []const u8, kid: []const u8, public_key: []const u8, challenge: []const u8, now: i64) bool {
    if (token.len > 8192 or public_key.len != 43) return false;
    const dot = std.mem.indexOfScalar(u8, token, '.') orelse return false;
    const encoded_message = token[0..dot];
    const signature_text = token[dot + 1 ..];
    if (signature_text.len != 86) return false;

    var public_bytes: [Ed25519.PublicKey.encoded_length]u8 = undefined;
    var signature_bytes: [Ed25519.Signature.encoded_length]u8 = undefined;
    var message_buffer: [6144]u8 = undefined;
    const message_size = decoder.calcSizeForSlice(encoded_message) catch return false;
    if (message_size == 0 or message_size > message_buffer.len) return false;
    const message = message_buffer[0..message_size];
    decoder.decode(&public_bytes, public_key) catch return false;
    decoder.decode(&signature_bytes, signature_text) catch return false;
    decoder.decode(message, encoded_message) catch return false;
    const key = Ed25519.PublicKey.fromBytes(public_bytes) catch return false;
    Ed25519.Signature.fromBytes(signature_bytes).verify(message, key) catch return false;

    const Claims = struct {
        v: u32,
        kid: []const u8,
        purpose: ?[]const u8 = null,
        request_id: ?[]const u8 = null,
        iat: ?i64 = null,
        exp: ?i64 = null,
        plan: ?[]const u8 = null,
        status: ?[]const u8 = null,
        features: std.json.Value = .null,
        not_before: ?i64 = null,
        lease_expires_at: ?i64 = null,
        license_expires_at: ?i64 = null,
    };
    const parsed = std.json.parseFromSlice(Claims, std.heap.page_allocator, message, .{ .ignore_unknown_fields = true }) catch return false;
    defer parsed.deinit();
    const claims = parsed.value;
    if (claims.v != 1 or !std.mem.eql(u8, claims.kid, kid)) return false;
    if (claims.purpose) |purpose| {
        if (!std.mem.eql(u8, purpose, "generate_dtf") or challenge.len == 0) return false;
        const issued = claims.iat orelse return false;
        const expires = claims.exp orelse return false;
        const requested = claims.request_id orelse return false;
        return issued >= 0 and issued <= now + 30 and expires > now and expires > issued and
            expires - issued == 90 and std.mem.eql(u8, requested, challenge);
    }

    const plan = claims.plan orelse return false;
    const status = claims.status orelse return false;
    if (std.mem.eql(u8, plan, "free") or !std.mem.eql(u8, status, "active")) return false;
    switch (claims.features) {
        .null, .array => {}, // Legacy leases predate the features object.
        .object => |features| if (features.get("daily_generations")) |limit| {
            if (limit != .null) return false;
        },
        else => return false,
    }
    return (claims.not_before orelse return false) <= now and
        now < (claims.lease_expires_at orelse return false) and
        now < (claims.license_expires_at orelse return false);
}

test "a signed DTF permit requires its live challenge and validity window" {
    const issuer = try Ed25519.KeyPair.generateDeterministic([_]u8{17} ** Ed25519.KeyPair.seed_length);
    const encoder = std.base64.url_safe_no_pad.Encoder;
    const json = "{\"v\":1,\"kid\":\"test\",\"purpose\":\"generate_dtf\",\"request_id\":\"dtf_test\",\"iat\":1000,\"exp\":1090}";
    const signature = try issuer.sign(json, null);
    var key_buffer: [43]u8 = undefined;
    var contents: [1024]u8 = undefined;
    var sig_buffer: [86]u8 = undefined;
    var token_buffer: [1200]u8 = undefined;
    const key = encoder.encode(&key_buffer, &issuer.public_key.toBytes());
    const token = try std.fmt.bufPrint(&token_buffer, "{s}.{s}", .{
        encoder.encode(&contents, json),
        encoder.encode(&sig_buffer, &signature.toBytes()),
    });
    try std.testing.expect(validToken(token, "test", key, "dtf_test", 1001));
    try std.testing.expect(!validToken(token, "test", key, "another_sheet", 1001));
    try std.testing.expect(!validToken(token, "test", key, "dtf_test", 1090));
    try std.testing.expect(!validToken(token, "different_key_id", key, "dtf_test", 1001));
    token_buffer[0] = if (token_buffer[0] == 'A') 'B' else 'A';
    try std.testing.expect(!validToken(token, "test", key, "dtf_test", 1001));
}
