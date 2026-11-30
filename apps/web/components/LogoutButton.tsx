"use client";

function getCookie(name: string): string {
  const match = document.cookie.split("; ").find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

export function LogoutButton() {
  return (
    <button
      className="rounded-md border border-gray-300 px-3 py-1.5 text-xs text-gray-700 hover:bg-gray-50"
      onClick={async () => {
        await fetch("/api/v1/auth/logout", {
          method: "POST",
          headers: { "x-csrf-token": getCookie("nms_csrf") },
        });
        window.location.href = "/login";
      }}
    >
      ออกจากระบบ
    </button>
  );
}
